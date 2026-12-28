import 'package:flutter_test/flutter_test.dart';
import 'package:auralis_link/models/paired_pc.dart';

void main() {
  test('PairedPc parses pairing QR payload', () {
    const raw =
        '{"pcName":"Abinand-PC","host":"192.168.1.42","port":53318,"token":"secret-token"}';
    final pc = PairedPc.tryParseQr(raw);

    expect(pc, isNotNull);
    expect(pc!.pcName, 'Abinand-PC');
    expect(pc.host, '192.168.1.42');
    expect(pc.port, 53318);
    expect(pc.token, 'secret-token');
    expect(pc.wsUri.toString(), 'ws://192.168.1.42:53318/ws?token=secret-token');
  });
}
