// zhihuman-helper: the few things the desktop widget needs from macOS that Electron does not offer.
//
//   selection [--no-copy]  The text selected in the frontmost app. Read through the Accessibility API; apps that do
//                          not expose it (many Electron and some browser views) get a ⌘C, after which the clipboard
//                          is put back as it was. Needs the Accessibility permission.
//   ocr <image>            The text in an image, recognised on this Mac by the Vision framework (Chinese and English).
//   capture <image>        Lets you frame part of the screen (the system's own crosshair) and saves it as <image>.
//   trust [--prompt]       Whether the Accessibility and Screen Recording permissions are granted; --prompt asks.
//
// Every command prints one JSON object on stdout. Nothing is sent anywhere.
import AppKit
import ApplicationServices
import Foundation
import Vision

func emit(_ obj: [String: Any]) -> Never {
  let data = (try? JSONSerialization.data(withJSONObject: obj, options: [])) ?? Data("{}".utf8)
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
  exit(0)
}

// ---- selected text -------------------------------------------------------------------
func frontmostApp() -> NSRunningApplication? { NSWorkspace.shared.frontmostApplication }

func axSelectedText() -> String? {
  let system = AXUIElementCreateSystemWide()
  var focused: CFTypeRef?
  guard AXUIElementCopyAttributeValue(system, kAXFocusedUIElementAttribute as CFString, &focused) == .success, let element = focused else { return nil }
  var value: CFTypeRef?
  guard AXUIElementCopyAttributeValue(element as! AXUIElement, kAXSelectedTextAttribute as CFString, &value) == .success else { return nil }
  let text = (value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
  return (text?.isEmpty ?? true) ? nil : text
}

// Waits until the keys of the shortcut that started us are let go, so the ⌘C below is not read with its modifiers (⌃⌥⌘C).
func waitForModifiersReleased(timeout: TimeInterval = 0.8) {
  let end = Date().addingTimeInterval(timeout)
  while Date() < end {
    let flags = CGEventSource.flagsState(.combinedSessionState)
    if !flags.contains(.maskAlternate) && !flags.contains(.maskCommand) && !flags.contains(.maskControl) && !flags.contains(.maskShift) { return }
    usleep(15_000)
  }
}

// Copies the selection with ⌘C and restores whatever the clipboard held before.
func copySelectedText() -> String? {
  let pb = NSPasteboard.general
  let saved: [[(NSPasteboard.PasteboardType, Data)]] = (pb.pasteboardItems ?? []).map { item in item.types.compactMap { t in item.data(forType: t).map { (t, $0) } } }
  let before = pb.changeCount
  waitForModifiersReleased()
  let src = CGEventSource(stateID: .combinedSessionState)
  let keyC: CGKeyCode = 8
  let down = CGEvent(keyboardEventSource: src, virtualKey: keyC, keyDown: true), up = CGEvent(keyboardEventSource: src, virtualKey: keyC, keyDown: false)
  down?.flags = .maskCommand; up?.flags = .maskCommand
  down?.post(tap: .cghidEventTap); up?.post(tap: .cghidEventTap)
  var text: String?
  let end = Date().addingTimeInterval(0.6)
  while Date() < end {
    if pb.changeCount != before { text = pb.string(forType: .string); break }
    usleep(20_000)
  }
  if pb.changeCount != before {
    pb.clearContents()
    let items = saved.map { pairs -> NSPasteboardItem in let it = NSPasteboardItem(); for (t, d) in pairs { it.setData(d, forType: t) }; return it }
    if !items.isEmpty { pb.writeObjects(items) }
  }
  let t = text?.trimmingCharacters(in: .whitespacesAndNewlines)
  return (t?.isEmpty ?? true) ? nil : t
}

// ---- text in an image ------------------------------------------------------------------
// Lines from Vision come with boxes; lines that follow each other closely form a paragraph. CJK lines are joined
// without a space, Latin lines with one, and a hyphen at a line end is dropped.
func recognise(_ path: String) -> [String: Any] {
  guard let image = NSImage(contentsOfFile: path), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return ["error": "无法读取截图"] }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  request.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US"]
  if #available(macOS 13.0, *) { request.automaticallyDetectsLanguage = true }
  do { try VNImageRequestHandler(cgImage: cg, options: [:]).perform([request]) } catch { return ["error": "文字识别失败:\(error.localizedDescription)"] }
  let lines = (request.results ?? []).compactMap { obs -> (String, CGRect)? in
    guard let top = obs.topCandidates(1).first else { return nil }
    return (top.string, obs.boundingBox)
  }.sorted { a, b in abs(a.1.midY - b.1.midY) > min(a.1.height, b.1.height) * 0.5 ? a.1.midY > b.1.midY : a.1.minX < b.1.minX }
  let isCJK: (Character?) -> Bool = { c in guard let s = c?.unicodeScalars.first else { return false }; return (0x2E80...0x9FFF).contains(s.value) || (0xF900...0xFAFF).contains(s.value) || (0xFF00...0xFFEF).contains(s.value) }
  var paragraphs: [String] = []
  var cur = "", prev: CGRect? = nil
  for (text, box) in lines {
    if let p = prev {
      let gap = p.minY - box.maxY
      let newPara = gap > box.height * 0.9 || box.minX - p.minX > box.height * 1.2
      if newPara { paragraphs.append(cur); cur = text }
      else if cur.hasSuffix("-"), let f = text.first, f.isLowercase { cur.removeLast(); cur += text }
      else if isCJK(cur.last) || isCJK(text.first) { cur += text }
      else { cur += " " + text }
    } else { cur = text }
    prev = box
  }
  if !cur.isEmpty { paragraphs.append(cur) }
  return ["text": paragraphs.joined(separator: "\n"), "lines": lines.count]
}

// ---- main ----------------------------------------------------------------------------------
let args = Array(CommandLine.arguments.dropFirst())
switch args.first {
case "trust":
  let prompt = args.contains("--prompt")
  let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: prompt] as CFDictionary
  let ax = AXIsProcessTrustedWithOptions(opts)
  var screen = CGPreflightScreenCaptureAccess()
  if prompt && args.contains("--screen") && !screen { screen = CGRequestScreenCaptureAccess() }
  emit(["accessibility": ax, "screen": screen])
case "selection":
  let app = frontmostApp()
  let name = app?.localizedName ?? ""
  if !AXIsProcessTrusted() { emit(["text": "", "app": name, "via": "", "trusted": false]) }
  if let t = axSelectedText() { emit(["text": t, "app": name, "via": "accessibility", "trusted": true]) }
  if !args.contains("--no-copy"), let t = copySelectedText() { emit(["text": t, "app": name, "via": "copy", "trusted": true]) }
  emit(["text": "", "app": name, "via": "", "trusted": true])
case "ocr":
  guard args.count > 1 else { emit(["error": "缺少图片路径"]) }
  emit(recognise(args[1]))
case "capture":
  guard args.count > 1 else { emit(["error": "缺少保存路径"]) }
  let p = Process()
  p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
  p.arguments = ["-i", "-x", "-o", args[1]] // interactive, silent, no window shadow
  do { try p.run(); p.waitUntilExit() } catch { emit(["error": "无法启动截图:\(error.localizedDescription)"]) }
  emit(["captured": FileManager.default.fileExists(atPath: args[1])])
default:
  emit(["error": "用法:zhihuman-helper selection|ocr <image>|capture <image>|trust [--prompt]"])
}
