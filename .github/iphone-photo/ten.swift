import CoreImage
import Foundation
// A 10-bit HEIC, as an iPhone writes an HDR screenshot.
let a = CommandLine.arguments
let picture = CIImage(contentsOf: URL(fileURLWithPath: a[1]))!.transformed(by: CGAffineTransform(scaleX: 0.3, y: 0.3))
try CIContext().writeHEIF10Representation(of: picture, to: URL(fileURLWithPath: a[2]), colorSpace: CGColorSpace(name: CGColorSpace.displayP3_PQ)!, options: [:])
