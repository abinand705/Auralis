enum TransferDirection { sent, received }

enum TransferKind { file, photo, link, text }

enum TransferStatus { inProgress, completed, failed }

class TransferItem {
  const TransferItem({
    required this.id,
    required this.title,
    required this.direction,
    required this.kind,
    required this.timestamp,
    this.subtitle,
    this.sizeBytes = 0,
    this.progress = 0.0,
    this.status = TransferStatus.inProgress,
    this.localPath,
    this.rawText,
  });

  final String id;
  final String title;
  final String? subtitle;
  final TransferDirection direction;
  final TransferKind kind;
  final int sizeBytes;
  final double progress; // 0.0 .. 1.0
  final TransferStatus status;
  final String? localPath;
  final String? rawText;
  final DateTime timestamp;

  TransferItem copyWith({
    String? title,
    String? subtitle,
    int? sizeBytes,
    double? progress,
    TransferStatus? status,
    String? localPath,
    String? rawText,
  }) {
    return TransferItem(
      id: id,
      title: title ?? this.title,
      subtitle: subtitle ?? this.subtitle,
      direction: direction,
      kind: kind,
      sizeBytes: sizeBytes ?? this.sizeBytes,
      progress: progress ?? this.progress,
      status: status ?? this.status,
      localPath: localPath ?? this.localPath,
      rawText: rawText ?? this.rawText,
      timestamp: timestamp,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'subtitle': subtitle,
        'direction': direction.name,
        'kind': kind.name,
        'sizeBytes': sizeBytes,
        'progress': progress,
        'status': status.name,
        'localPath': localPath,
        'rawText': rawText,
        'timestamp': timestamp.toIso8601String(),
      };

  factory TransferItem.fromJson(Map<String, dynamic> json) {
    return TransferItem(
      id: json['id'] as String? ?? DateTime.now().microsecondsSinceEpoch.toString(),
      title: json['title'] as String? ?? 'Transfer',
      subtitle: json['subtitle'] as String?,
      direction: TransferDirection.values.firstWhere(
        (d) => d.name == json['direction'],
        orElse: () => TransferDirection.sent,
      ),
      kind: TransferKind.values.firstWhere(
        (k) => k.name == json['kind'],
        orElse: () => TransferKind.file,
      ),
      sizeBytes: (json['sizeBytes'] as num?)?.toInt() ?? 0,
      progress: (json['progress'] as num?)?.toDouble() ?? 1.0,
      status: TransferStatus.values.firstWhere(
        (s) => s.name == json['status'],
        orElse: () => TransferStatus.completed,
      ),
      localPath: json['localPath'] as String?,
      rawText: json['rawText'] as String?,
      timestamp: DateTime.tryParse(json['timestamp'] as String? ?? '') ??
          DateTime.now(),
    );
  }

  String get formattedSize {
    if (sizeBytes <= 0) return '';
    const kb = 1024.0;
    const mb = kb * 1024;
    const gb = mb * 1024;
    if (sizeBytes >= gb) return '${(sizeBytes / gb).toStringAsFixed(2)} GB';
    if (sizeBytes >= mb) return '${(sizeBytes / mb).toStringAsFixed(1)} MB';
    if (sizeBytes >= kb) return '${(sizeBytes / kb).toStringAsFixed(0)} KB';
    return '$sizeBytes B';
  }
}
