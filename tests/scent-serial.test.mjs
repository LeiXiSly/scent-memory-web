import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScentSerial } from '../lib/scent-serial.ts';

test('restart queues STOP after the mix even before the ESP32 replies', async () => {
  const commands = [];
  const states = [];
  const encoder = new TextEncoder();
  let incoming;
  let mixId;
  const port = {
    readable: new ReadableStream({ start(controller) { incoming = controller; } }),
    writable: new WritableStream({ write(bytes) {
      const packet = new TextDecoder().decode(bytes).trim();
      const [, id, command, ...channels] = packet.split(' ');
      commands.push([command, ...channels].join(' '));
      if (command === 'HELLO') {
        incoming.enqueue(encoder.encode('unrelated boot output\nSCENT1 '));
        incoming.enqueue(encoder.encode(`${id} READY GPIO\r\n`));
      }
      if (command === 'MIX') mixId = id;
      if (command === 'STOP') incoming.enqueue(encoder.encode(`SCENT1 ${mixId} ON\nSCENT1 ${id} OFF\n`));
    } }),
    async open(options) { assert.equal(options.baudRate, 115200); },
    async close() {},
  };
  const { device, mode } = await ScentSerial.open(port, state => states.push(state));
  try {
    assert.equal(mode, 'GPIO');
    await Promise.all([device.mix([3, 6, 7, 10]), device.stop()]);
    assert.deepEqual(commands, ['HELLO', 'MIX 3 6 7 10', 'STOP']);
    assert.deepEqual(states, ['ON', 'OFF']);
  } finally {
    await device.close();
  }
});
