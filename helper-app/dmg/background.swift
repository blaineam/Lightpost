// Draws the picture behind the icons in the Helper's disk image: Lightpost's night-blue,
// the lamp's glow, and an arrow from the app to Applications.
//   swift helper-app/dmg/background.swift <outputFolder>
// Writes background.png (660x400) and background@2x.png (1320x800); build-dmg.sh joins them.

import AppKit

let outputDir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "."
let width: CGFloat = 660
let height: CGFloat = 400

func color(_ hex: Int, _ alpha: CGFloat = 1) -> NSColor {
    NSColor(red: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: alpha)
}

func render(scale: Int, to path: String) throws {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: Int(width) * scale, pixelsHigh: Int(height) * scale,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    // Points stay 660x400 so Finder shows it at that size and the extra pixels make it sharp.
    rep.size = NSSize(width: width, height: height)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)

    let rect = NSRect(x: 0, y: 0, width: width, height: height)
    NSGradient(colors: [color(0x0f1520), color(0x1d2940)])!.draw(in: rect, angle: -60)

    // The lamp's glow, above and between the two icons.
    NSGradient(colors: [color(0x7fd8ff, 0.22), color(0x7fd8ff, 0)])!
        .draw(fromCenter: NSPoint(x: width / 2, y: height * 0.55), radius: 0, toCenter: NSPoint(x: width / 2, y: height * 0.55), radius: 330, options: [])

    func centered(_ text: String, size: CGFloat, weight: NSFont.Weight, tint: NSColor, y: CGFloat) {
        let attributes: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: tint]
        let line = text as NSString
        line.draw(at: NSPoint(x: (width - line.size(withAttributes: attributes).width) / 2, y: y), withAttributes: attributes)
    }
    centered("Lightpost Helper", size: 26, weight: .bold, tint: color(0xeaf6ff), y: height - 70)
    centered("Drag it onto Applications to install", size: 13, weight: .medium, tint: color(0x9db4d6), y: height - 96)
    centered("Put your website on your own domain.", size: 11, weight: .regular, tint: color(0x6f86a8), y: 28)

    // An arrow from the app (left) to Applications (right).
    let y = height / 2 - 12
    let arrow = NSBezierPath()
    arrow.move(to: NSPoint(x: 245, y: y))
    arrow.line(to: NSPoint(x: 405, y: y))
    arrow.move(to: NSPoint(x: 393, y: y + 10))
    arrow.line(to: NSPoint(x: 408, y: y))
    arrow.line(to: NSPoint(x: 393, y: y - 10))
    arrow.lineWidth = 2.5
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    color(0x7fd8ff, 0.75).setStroke()
    arrow.stroke()

    NSGraphicsContext.restoreGraphicsState()
    guard let png = rep.representation(using: .png, properties: [:]) else { fatalError("could not make the picture") }
    try png.write(to: URL(fileURLWithPath: path))
}

try render(scale: 1, to: "\(outputDir)/background.png")
try render(scale: 2, to: "\(outputDir)/background@2x.png")
print("Made the disk image background in \(outputDir)")
