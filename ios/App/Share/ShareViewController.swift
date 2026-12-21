import UIKit
import ImageIO
import UniformTypeIdentifiers

// Super Pools in every app's share sheet (docs/DEVELOPMENT.md §9.96): a screenshot, a photo, a link or some words.
// This half only keeps what was shared where the app can read it (Shared/ShareIn.swift) and says so; it has no
// sign-in and sends nothing. The member opens Super Pools, where the share is waiting with the chat it will go to.
// It doesn't open the app itself: an extension has no sanctioned way to, and the usual workaround is one Apple has
// broken before.
final class ShareViewController: UIViewController {
    // what the loaders gather, from whichever threads they answer on
    private final class Found: @unchecked Sendable {
        let lock = NSLock()
        var words: [String] = []
        var jpeg: Data?
        func add(_ word: String) { lock.lock(); words.append(word); lock.unlock() }
        func set(_ data: Data?) { lock.lock(); jpeg = data; lock.unlock() }
    }

    private let heading = UILabel()
    private let detail = UILabel()
    private let spinner = UIActivityIndicatorView(style: .medium)
    private let done = UIButton(type: .system)
    private let gold = UIColor(red: 0.97, green: 0.77, blue: 0.28, alpha: 1)

    override func viewDidLoad() {
        super.viewDidLoad()
        layout()
        collect()
    }

    private func layout() {
        view.backgroundColor = UIColor(red: 0.02, green: 0.03, blue: 0.06, alpha: 0.6)
        let card = UIView()
        card.backgroundColor = UIColor(red: 0.07, green: 0.10, blue: 0.18, alpha: 1)
        card.layer.cornerRadius = 28
        card.layer.borderWidth = 1
        card.layer.borderColor = UIColor(white: 1, alpha: 0.10).cgColor

        let brand = UILabel()
        brand.text = "SUPER POOLS"
        brand.font = .systemFont(ofSize: 12, weight: .heavy)
        brand.textColor = gold

        heading.text = "Getting it ready"
        heading.font = .systemFont(ofSize: 22, weight: .bold)
        heading.textColor = .white
        heading.numberOfLines = 0

        detail.text = ""
        detail.font = .systemFont(ofSize: 15, weight: .regular)
        detail.textColor = UIColor(white: 1, alpha: 0.72)
        detail.numberOfLines = 0

        spinner.color = .white
        spinner.startAnimating()

        var config = UIButton.Configuration.filled()
        config.title = "Done"
        config.baseBackgroundColor = gold
        config.baseForegroundColor = UIColor(red: 0.05, green: 0.07, blue: 0.13, alpha: 1)
        config.cornerStyle = .large
        config.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 20, bottom: 14, trailing: 20)
        done.configuration = config
        done.isHidden = true
        done.addTarget(self, action: #selector(finish), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [brand, heading, detail, spinner, done])
        stack.axis = .vertical
        stack.spacing = 10
        stack.setCustomSpacing(18, after: detail)
        stack.alignment = .fill
        stack.translatesAutoresizingMaskIntoConstraints = false
        card.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(stack)
        view.addSubview(card)
        NSLayoutConstraint.activate([
            card.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            card.leadingAnchor.constraint(greaterThanOrEqualTo: view.layoutMarginsGuide.leadingAnchor),
            card.trailingAnchor.constraint(lessThanOrEqualTo: view.layoutMarginsGuide.trailingAnchor),
            card.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            card.widthAnchor.constraint(lessThanOrEqualToConstant: 420),
            card.widthAnchor.constraint(greaterThanOrEqualToConstant: 280),
            stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 22),
            stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -22),
            stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 22),
            stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -22)
        ])
    }

    // the first picture, every link and every piece of text in what was shared
    private func collect() {
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        let found = Found()
        let wait = DispatchGroup()

        if let picture = providers.first(where: { $0.hasItemConformingToTypeIdentifier(UTType.image.identifier) }) {
            wait.enter()
            picture.loadDataRepresentation(forTypeIdentifier: UTType.image.identifier) { data, _ in
                found.set(data.flatMap { ShareViewController.jpeg(from: $0) })
                wait.leave()
            }
        }
        for provider in providers {
            let isFile = provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier)
            if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) && !isFile {
                wait.enter()
                _ = provider.loadObject(ofClass: URL.self) { url, _ in
                    if let url = url, !url.isFileURL { found.add(url.absoluteString) }
                    wait.leave()
                }
            } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) && !isFile {
                wait.enter()
                _ = provider.loadObject(ofClass: String.self) { text, _ in
                    if let text = text { found.add(text) }
                    wait.leave()
                }
            }
        }
        wait.notify(queue: .main) { [weak self] in
            var seen = Set<String>()
            let words = found.words
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty && seen.insert($0).inserted }
                .joined(separator: "\n")
            let kept = ShareInBox.write(text: String(words.prefix(2000)), jpeg: found.jpeg)
            self?.show(kept: kept)
        }
    }

    // a picture no bigger than the chat keeps, turned the way it was taken, as a JPEG every phone can show
    private static func jpeg(from data: Data) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 2048
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return UIImage(cgImage: image).jpegData(compressionQuality: 0.85)
    }

    private func show(kept: Bool) {
        spinner.stopAnimating()
        spinner.isHidden = true
        done.isHidden = false
        if kept {
            heading.text = "Ready for your chat"
            detail.text = "Open Super Pools to say something about it and send it. Nothing is sent until you do."
        } else {
            heading.text = "That can't go to the chat"
            detail.text = "Super Pools takes a picture, a link or some words."
        }
    }

    @objc private func finish() {
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
}
