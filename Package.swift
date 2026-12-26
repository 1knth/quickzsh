// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "quickzsh",
    platforms: [.macOS(.v14)],
    products: [
        .executable(name: "quickzsh", targets: ["QuickZsh"])
    ],
    targets: [
        .executableTarget(
            name: "QuickZsh",
            path: "Sources/QuickZsh",
            linkerSettings: [
                .linkedFramework("AppKit"),
                .linkedFramework("QuartzCore"),
                .linkedFramework("CoreGraphics"),
                .linkedFramework("CoreText"),
                .linkedFramework("CoreVideo"),
                .linkedFramework("CoreAudio"),
                .linkedFramework("CoreWLAN"),
                .linkedFramework("AudioToolbox"),
                .linkedFramework("AVFoundation"),
                .linkedFramework("IOKit"),
                .linkedFramework("Network")
            ]
        ),
        .testTarget(
            name: "QuickZshTests",
            dependencies: ["QuickZsh"],
            path: "Tests/QuickZshTests"
        )
    ]
)
