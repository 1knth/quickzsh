import AppKit
import Foundation

struct HourlyWeather: Equatable {
    var hourLabel: String
    var symbolName: String
    var tempText: String
}

struct WeatherState: Equatable {
    var symbolName: String = "cloud.sun.fill"
    var tempText: String = "--°"
    var condition: String = "Weather"
    var highText: String = "--°"
    var lowText: String = "--°"
    var location: String = "Markham"
    var hourly: [HourlyWeather] = []
    var hasData: Bool = false
}

final class WeatherService {
    var state = WeatherState()
    var onChange: (() -> Void)?

    private var locationName: String
    private var latitude: Double
    private var longitude: Double
    private var cachePath: String
    private let session: URLSession
    private var timer: Timer?
    private var wakeObserver: NSObjectProtocol?

    init(config: WeatherConfig? = nil) {
        self.locationName = config?.location ?? "Markham"
        self.latitude = config?.latitude ?? 43.8561
        self.longitude = config?.longitude ?? -79.3370
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 10
        self.session = URLSession(configuration: cfg)
        self.cachePath = Self.makeCachePath(latitude: self.latitude, longitude: self.longitude)
        self.state.location = self.locationName
        if let data = try? Data(contentsOf: URL(fileURLWithPath: cachePath)) {
            parse(data)
        }
    }

    func configure(_ config: WeatherConfig?) {
        let nextLoc = config?.location ?? "Markham"
        let nextLat = config?.latitude ?? 43.8561
        let nextLon = config?.longitude ?? -79.3370
        let changed = nextLoc != locationName || nextLat != latitude || nextLon != longitude
        guard changed else { return }
        locationName = nextLoc
        latitude = nextLat
        longitude = nextLon
        cachePath = Self.makeCachePath(latitude: nextLat, longitude: nextLon)
        state = WeatherState(location: nextLoc)
        if let data = try? Data(contentsOf: URL(fileURLWithPath: cachePath)) {
            parse(data)
        }
        onChange?()
        fetch()
    }

    private static func makeCachePath(latitude: Double, longitude: Double) -> String {
        let latKey = Int((latitude * 100).rounded())
        let lonKey = Int((longitude * 100).rounded())
        return "\(NSTemporaryDirectory())quickzsh-weather-\(getuid())-\(latKey)_\(lonKey).json"
    }

    func start() {
        fetch()
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 600.0, repeats: true) { [weak self] _ in
            self?.fetch()
        }
        wakeObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didWakeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
                self?.fetch()
            }
        }
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        if let wakeObserver { NSWorkspace.shared.notificationCenter.removeObserver(wakeObserver) }
    }

    func fetch() {
        let lat = latitude
        let lon = longitude
        let targetCachePath = cachePath
        let urlStr = "https://api.open-meteo.com/v1/forecast?latitude=\(lat)&longitude=\(lon)&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,precipitation,is_day&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&forecast_hours=6&timezone=auto"
        guard let url = URL(string: urlStr) else { return }
        Task { [weak self] in
            guard let self,
                  let (data, resp) = try? await self.session.data(from: url),
                  let http = resp as? HTTPURLResponse, http.statusCode == 200 else {
                return
            }
            try? data.write(to: URL(fileURLWithPath: targetCachePath), options: .atomic)
            await MainActor.run {
                guard self.latitude == lat && self.longitude == lon else { return }
                if self.parse(data) {
                    self.onChange?()
                }
            }
        }
    }

    @discardableResult
    private func parse(_ data: Data) -> Bool {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let current = json["current"] as? [String: Any],
              let temp = current["temperature_2m"] as? Double,
              let code = current["weather_code"] as? Int else {
            return false
        }
        let isDay = (current["is_day"] as? Int) ?? 1
        let daily = json["daily"] as? [String: Any]
        let hiArr = daily?["temperature_2m_max"] as? [Double]
        let loArr = daily?["temperature_2m_min"] as? [Double]
        let hi = hiArr?.first ?? temp
        let lo = loArr?.first ?? temp

        var hourlyList: [HourlyWeather] = []
        if let hourly = json["hourly"] as? [String: Any],
           let temps = hourly["temperature_2m"] as? [Double],
           let codes = hourly["weather_code"] as? [Int],
           let times = hourly["time"] as? [String],
           let days = hourly["is_day"] as? [Int] {
            let maxIdx = min(6, temps.count, codes.count, times.count, days.count)
            hourlyList.reserveCapacity(max(0, maxIdx - 1))
            for i in 1..<maxIdx {
                hourlyList.append(HourlyWeather(
                    hourLabel: Self.formatHourLabel(times[i]),
                    symbolName: Self.symbol(code: codes[i], isDay: days[i] != 0),
                    tempText: Self.formatTemp(temps[i])
                ))
            }
        }

        let next = WeatherState(
            symbolName: Self.symbol(code: code, isDay: isDay != 0),
            tempText: Self.formatTemp(temp),
            condition: Self.conditionText(code: code),
            highText: Self.formatTemp(hi),
            lowText: Self.formatTemp(lo),
            location: locationName,
            hourly: hourlyList,
            hasData: true
        )
        let changed = next != state
        state = next
        return changed
    }

    private static func formatHourLabel(_ iso: String) -> String {
        guard let tIdx = iso.firstIndex(of: "T") else { return "" }
        let start = iso.index(after: tIdx)
        guard let end = iso.index(start, offsetBy: 2, limitedBy: iso.endIndex),
              let hour24 = Int(iso[start..<end]),
              (0...23).contains(hour24) else {
            return ""
        }
        let suffix = hour24 >= 12 ? "PM" : "AM"
        let hour12 = hour24 % 12 == 0 ? 12 : hour24 % 12
        return "\(hour12) \(suffix)"
    }

    private static func formatTemp(_ val: Double) -> String {
        let rounded = Int(val.rounded())
        return "\(rounded == 0 ? 0 : rounded)°"
    }

    static func symbol(code: Int, isDay: Bool) -> String {
        switch code {
        case 0, 1: return isDay ? "sun.max.fill" : "moon.stars.fill"
        case 2: return isDay ? "cloud.sun.fill" : "cloud.moon.fill"
        case 3: return "cloud.fill"
        case 45, 48: return "cloud.fog.fill"
        case 51, 53, 55, 56, 57: return "cloud.drizzle.fill"
        case 61, 63, 65, 66, 67, 80, 81, 82: return "cloud.rain.fill"
        case 71, 73, 75, 77, 85, 86: return "cloud.snow.fill"
        case 95, 96, 99: return "cloud.bolt.rain.fill"
        default: return "cloud.fill"
        }
    }

    static func conditionText(code: Int) -> String {
        switch code {
        case 0: return "Clear"
        case 1: return "Mostly clear"
        case 2: return "Partly cloudy"
        case 3: return "Overcast"
        case 45, 48: return "Fog"
        case 51, 53, 55, 56, 57: return "Drizzle"
        case 61, 63, 65, 66, 67, 80, 81, 82: return "Rain"
        case 71, 73, 75, 77, 85, 86: return "Snow"
        case 95, 96, 99: return "Thunderstorms"
        default: return "Weather"
        }
    }
}
