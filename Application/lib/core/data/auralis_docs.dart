class AuralisDocItem {
  const AuralisDocItem({required this.title, required this.body});

  final String title;
  final String body;
}

class AuralisDocBlock {
  const AuralisDocBlock({
    this.heading,
    this.paragraphs = const [],
    this.bullets = const [],
    this.numbered = const [],
  });

  final String? heading;
  final List<String> paragraphs;
  final List<String> bullets;
  final List<AuralisDocItem> numbered;
}

class AuralisDocPage {
  const AuralisDocPage({
    required this.id,
    required this.listLabel,
    required this.title,
    this.effectiveDate,
    required this.blocks,
  });

  final String id;
  final String listLabel;
  final String title;
  final String? effectiveDate;
  final List<AuralisDocBlock> blocks;
}

const List<AuralisDocPage> kAuralisDocs = [
  AuralisDocPage(
    id: 'about',
    listLabel: 'About Auralis & Auralis Link',
    title: 'About Auralis',
    blocks: [
      AuralisDocBlock(
        paragraphs: [
          'Auralis is a local-first desktop ecosystem for Windows 11 designed to replace cluttered taskbars and cloud-dependent file transfers with a clean, minimalist top-bar notch, interactive desktop widgets, and a seamless Android companion app (Auralis Link).',
          'Built with Tauri v2, Rust, React, and TypeScript on Windows and Flutter on Android, Auralis prioritizes speed, low resource usage, and privacy. Communication between your phone and PC happens directly over your local Wi-Fi network (LAN) without routing your files, clipboard text, or notes through third-party cloud servers.',
        ],
        bullets: [
          'Developer: Abinand E S (github.com/abinand705)',
          'Website: https://abinandes.vercel.app/',
          'Desktop Stack: Tauri v2 • Rust (Axum) • React • TypeScript • WebView2',
          'Mobile Stack: Flutter • Android • Dio • WebSocket',
        ],
      ),
    ],
  ),
  AuralisDocPage(
    id: 'how',
    listLabel: 'How Auralis Works',
    title: 'How Auralis Works',
    blocks: [
      AuralisDocBlock(
        numbered: [
          AuralisDocItem(
            title: 'Desktop Shell & Widgets (Windows)',
            body:
                'Auralis runs as a lightweight background application on Windows 11 using a frameless WebView2 top-bar notch (main) and a desktop-pinned widget layer (widgets). Smart hit-testing allows empty desktop space to pass mouse clicks directly through to Windows while keeping widgets, menus, and controls responsive.',
          ),
          AuralisDocItem(
            title: 'Opaque QR Pairing (No Cloud Accounts)',
            body:
                'When you open Settings → Phone Drop Zone on Windows, Auralis starts a local HTTP/WebSocket server on port 53318 and generates an opaque auralis://pair?... QR code containing a cryptographic pairing token. Scanning it with Auralis Link verifies the token over your local network and saves the paired PC securely on your device.',
          ),
          AuralisDocItem(
            title: 'Direct LAN Transfers & Real-Time Sync',
            body:
                'File Transfers: Files sent between your phone and PC stream directly in chunks over HTTP (POST /upload and GET /download) straight to your chosen save folder—no external server, no artificial 512 MB file limit, and no full-file memory buffering.\nLive Controls & Sync: Media playback, volume control, clipboard pushes, quick notes, checklist items, PC quick actions, and optional battery updates travel over an authenticated local WebSocket connection (/ws?token=...).',
          ),
          AuralisDocItem(
            title: 'Update Checks',
            body:
                'When you manually check for updates (or on startup), Auralis fetches public release metadata (latest.json) from GitHub Releases to check if a newer signed version is available.',
          ),
        ],
      ),
    ],
  ),
  AuralisDocPage(
    id: 'features',
    listLabel: 'Functions & Features',
    title: 'Functions & Features',
    blocks: [
      AuralisDocBlock(
        heading: 'Desktop (Auralis Windows)',
        bullets: [
          'Interactive Top-Bar Notch: System status marquee, live transfer progress bar hugging the notch edge, phone connectivity indicator, and quick glance stats.',
          'Customizable Desktop Widgets: Clock, Weather, Notes, Mini Checklist, Upcoming Events, and Media widgets with multiple shapes (Scalloped, Squircle, Pill, Clover, Arch, Card) and size presets (Small, Medium, Large).',
          'Phone Drop Zone: Receive files straight into your chosen Windows folder, send files directly back to Android, and view a local Transfer History with quick folder access.',
          'Auto-Start & Single Instance: Optional launch with Windows and clean single-instance protection.',
          'In-App Updater: Signed updates delivered via Tauri v2 Updater and GitHub Releases.',
        ],
      ),
      AuralisDocBlock(
        heading: 'Mobile (Auralis Link Android)',
        bullets: [
          'One-Tap Pairing & Auto-Reconnect: Opaque QR pairing and local network discovery.',
          'Multi-File Transfer Queue: Send multiple files or photos at once with a "Preparing file(s)..." state, live speed (MB/s), ETA readout, and cancel support.',
          'Android Share Sheet Integration: Share photos, videos, PDFs, APKs, or links directly from any Android app to your PC.',
          'Camera → PC: Snap a photo or document and send it straight to your desktop receive folder.',
          'PC Remote Controls: Media controls (Prev, Play / Pause, Next), live volume slider, PC Quick Actions (Lock PC, Mute, Sleep Display, Ping PC), and Presentation Slide Remote (← Prev / Next →).',
          'Notes, Checklist & Clipboard Sync: Push text/URLs and keep quick notes and to-do items synced with desktop widgets.',
          'Custom Storage Path & Notifications: Choose where incoming files are saved on Android and receive transfer-complete notifications with one-tap open.',
        ],
      ),
    ],
  ),
  AuralisDocPage(
    id: 'data',
    listLabel: 'Data & Permissions',
    title: 'What Data Auralis Fetches & Permissions Used',
    blocks: [
      AuralisDocBlock(
        paragraphs: [
          'Auralis is built to operate local-first. We do not run analytics trackers, sell personal data, display ads, or require user accounts.',
        ],
      ),
      AuralisDocBlock(
        heading: 'Data & Permissions Used Locally',
        bullets: [
          'Local Network / Wi-Fi Access (INTERNET, ACCESS_NETWORK_STATE): Used strictly to connect your phone and PC on your local Wi-Fi network (port 53318), check for app updates on GitHub Releases, and submit the optional Contact & Feedback form when you click Send.',
          'Camera (Android CAMERA): Used only when you actively open the QR Pairing Scanner or Camera → PC capture tool. No camera feed is stored or transmitted externally.',
          'Storage / Files: Used strictly to read files you explicitly select to send and to write files you receive into your chosen Receive Folder.',
          'Notifications (Android): Used solely to notify you when a file transfer finishes.',
          'System Info (Windows): Read locally inside Settings → About (OS version, CPU/RAM summary, WebView2 runtime version, local server status) so you can view or copy it for troubleshooting. It is never uploaded automatically.',
          "Phone Battery Status (Optional Toggle): Only shared over your local WebSocket to your paired PC's notch if you enable the setting.",
          'Transfer History & Preferences: Stored strictly on your device (localStorage on Windows / SharedPreferences on Android).',
        ],
      ),
      AuralisDocBlock(
        heading: 'Data Sent Over the Internet (Only When Triggered)',
        bullets: [
          'Update Check: Fetches public version metadata from github.com/abinand705/Auralis/releases.',
          'Contact & Feedback Form: Only when you manually fill out and submit Name, Email, and Message in Settings → Contact & Feedback, that message is sent via FormSubmit so the developer can respond.',
        ],
      ),
    ],
  ),
  AuralisDocPage(
    id: 'privacy',
    listLabel: 'Privacy Policy',
    title: 'Privacy Policy',
    effectiveDate: 'December 31, 2026',
    blocks: [
      AuralisDocBlock(
        numbered: [
          AuralisDocItem(
            title: 'No Account & No Tracking',
            body:
                'Auralis and Auralis Link do not require registration, login, or cloud accounts. We do not use third-party advertising SDKs, behavioral analytics, or background telemetry.',
          ),
          AuralisDocItem(
            title: 'Local-Only File & Sync Processing',
            body:
                'All file transfers, clipboard pushes, notes, checklist items, media commands, and PC quick actions remain exclusively inside your local network between your paired devices. Your files are never uploaded to or inspected by any server operated by the developer.',
          ),
          AuralisDocItem(
            title: 'Pairing Security',
            body:
                'Pairing uses a locally generated token (auralis://pair?...) stored only on your paired devices. You can revoke access at any time by clicking Unpair in either app.',
          ),
          AuralisDocItem(
            title: 'Local Storage & Control',
            body:
                'Transfer history, paired device tokens, widget layouts, and preferences are stored locally on your PC and phone. You can clear your transfer history, reset all settings, or uninstall either app at any time to permanently remove all local data.',
          ),
          AuralisDocItem(
            title: 'External Services',
            body:
                'GitHub Releases: Used only to check for and download signed app updates.\nFormSubmit: Used only if you voluntarily submit the Contact & Feedback form.',
          ),
          AuralisDocItem(
            title: 'Changes to This Policy',
            body:
                'Updates to this Privacy Policy will be reflected in future releases of Auralis, Auralis Link, and on https://abinandes.vercel.app/.',
          ),
          AuralisDocItem(
            title: 'Contact',
            body:
                'For privacy questions or bug reports, use the in-app Contact & Feedback form or open an issue on GitHub (github.com/abinand705).',
          ),
        ],
      ),
    ],
  ),
  AuralisDocPage(
    id: 'terms',
    listLabel: 'Terms & Conditions',
    title: 'Terms & Conditions',
    effectiveDate: 'December 31, 2026',
    blocks: [
      AuralisDocBlock(
        numbered: [
          AuralisDocItem(
            title: 'Acceptance of Terms',
            body:
                'By downloading, installing, or using Auralis (Windows) or Auralis Link (Android), you agree to these Terms & Conditions.',
          ),
          AuralisDocItem(
            title: 'License & Permitted Use',
            body:
                'Auralis and Auralis Link are provided for personal, non-commercial use. You may install and run the software on your own Windows and Android devices to manage desktop widgets, transfer files over your local network, and use remote control features.',
          ),
          AuralisDocItem(
            title: 'Network & Security Responsibility',
            body:
                'Because Auralis transfers data over your local Wi-Fi network without an external relay, you are responsible for using it on trusted private networks and keeping your pairing QR code private. Only pair devices you own or trust.',
          ),
          AuralisDocItem(
            title: 'Acceptable Use',
            body:
                'You agree not to use Auralis to transmit malicious software, unlawfully obtained content, or violate any applicable local laws.',
          ),
          AuralisDocItem(
            title: 'No Warranty ("As Is")',
            body:
                'The software is provided "as is" and "as available," without warranties of any kind, express or implied—including fitness for a particular purpose, uninterrupted operation, or error-free performance.',
          ),
          AuralisDocItem(
            title: 'Limitation of Liability',
            body:
                'To the maximum extent permitted by law, the developer (Abinand E S) shall not be liable for any indirect, incidental, or consequential damages, including data loss, failed transfers, or system interruptions arising from your use of the software. Always keep backups of critical files.',
          ),
          AuralisDocItem(
            title: 'Updates & Modifications',
            body:
                'Features, compatibility, and these terms may be updated in future versions. Continued use of Auralis after an update constitutes acceptance of the revised terms.',
          ),
        ],
      ),
    ],
  ),
];
