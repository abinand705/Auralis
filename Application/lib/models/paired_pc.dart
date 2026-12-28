import 'dart:convert';

class PairedPc {
  const PairedPc({
    required this.pcName,
    required this.host,
    required this.port,
    required this.token,
  });

  final String pcName;
  final String host;
  final int port;
  final String token;

  String get baseUrl => 'http://$host:$port';

  Uri get wsUri => Uri(
        scheme: 'ws',
        host: host,
        port: port,
        path: '/ws',
        queryParameters: {'token': token},
      );

  Uri uploadUri() => Uri(
        scheme: 'http',
        host: host,
        port: port,
        path: '/upload',
        queryParameters: {'token': token},
      );

  Uri textUri() => Uri(
        scheme: 'http',
        host: host,
        port: port,
        path: '/text',
        queryParameters: {'token': token},
      );

  Uri downloadUri(String fileId) => Uri(
        scheme: 'http',
        host: host,
        port: port,
        path: '/download/$fileId',
        queryParameters: {'token': token},
      );

  Uri pingUri() => Uri(
        scheme: 'http',
        host: host,
        port: port,
        path: '/ping',
        queryParameters: {'token': token},
      );

  Map<String, dynamic> toJson() => {
        'pcName': pcName,
        'host': host,
        'port': port,
        'token': token,
      };

  String toRawJson() => jsonEncode(toJson());

  factory PairedPc.fromJson(Map<String, dynamic> json) {
    final rawHost = (json['host'] as String? ?? '').trim();
    final rawName = (json['pcName'] as String? ?? '').trim();
    final rawToken = (json['token'] as String? ?? '').trim();
    final rawPort = json['port'];
    final parsedPort = rawPort is int
        ? rawPort
        : int.tryParse(rawPort?.toString() ?? '') ?? 53318;

    if (rawHost.isEmpty) {
      throw const FormatException('Missing PC host address.');
    }

    return PairedPc(
      pcName: rawName.isEmpty ? rawHost : rawName,
      host: rawHost,
      port: parsedPort.clamp(1, 65535),
      token: rawToken,
    );
  }

  /// Parses the pairing QR JSON payload:
  /// `{"pcName":"Abinand-PC","host":"192.168.x.x","port":53318,"token":"<secret>"}`
  static PairedPc? tryParseQr(String raw) {
    try {
      final decoded = jsonDecode(raw.trim());
      if (decoded is Map<String, dynamic>) {
        return PairedPc.fromJson(decoded);
      }
      return null;
    } catch (_) {
      return null;
    }
  }
}
