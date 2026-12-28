cask "quickzsh" do
  version "0.5.0"
  sha256 "6c94cfd495a06c7a0c51839684a4b5fbffb2175ef2498c90c3892d1842669e63"

  url "https://github.com/1knth/quickzsh/releases/download/v#{version}/QuickZsh-#{version}.dmg"
  name "QuickZsh"
  desc "Status bars, notch islands and desktop widgets written in TSX"
  homepage "https://github.com/1knth/quickzsh"

  auto_updates true
  depends_on macos: :sonoma

  app "QuickZsh.app"

  uninstall launchctl: "com.quickzsh.agent"

  zap trash: [
    "~/.config/quickzsh",
    "~/.local/bin/quickzsh",
    "~/Library/Application Support/quickzsh",
    "~/Library/Logs/quickzsh.log",
  ]

  caveats <<~EOS
    Open QuickZsh from Applications to finish setup. macOS blocks the first open:
    go to System Settings > Privacy & Security and click Open Anyway.
  EOS
end
