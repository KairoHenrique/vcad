import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, Device, State } from 'react-native-ble-plx';
import { BleOffsetConfig, BleRawPacketLog } from '../types/models';

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function decodeBase64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const bytes: number[] = [];
  let i = 0;
  while (i < clean.length) {
    const e1 = BASE64_CHARS.indexOf(clean.charAt(i++));
    const e2 = BASE64_CHARS.indexOf(clean.charAt(i++));
    const c3 = clean.charAt(i++);
    const c4 = clean.charAt(i++);
    const e3 = c3 === '=' ? 64 : BASE64_CHARS.indexOf(c3);
    const e4 = c4 === '=' ? 64 : BASE64_CHARS.indexOf(c4);

    if (e1 < 0 || e2 < 0) break;
    const n = (e1 << 18) | (e2 << 12) | ((e3 & 63) << 6) | (e4 & 63);
    bytes.push((n >> 16) & 0xff);
    if (e3 !== 64 && e3 >= 0) bytes.push((n >> 8) & 0xff);
    if (e4 !== 64 && e4 >= 0) bytes.push(n & 0xff);
  }
  return new Uint8Array(bytes);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

/** Normaliza MAC/ID BLE para comparar (OKOK mostra 80:F4:16:AC:EC:F8). */
export function normalizeBleDeviceId(id: string): string {
  return (id || '').replace(/[^0-9a-f]/gi, '').toLowerCase();
}

export function formatBleMac(id: string): string {
  const hex = normalizeBleDeviceId(id);
  if (hex.length === 12) {
    return hex
      .match(/.{1,2}/g)!
      .join(':')
      .toUpperCase();
  }
  return id;
}

export function bleDeviceIdsMatch(a: string, b: string): boolean {
  const na = normalizeBleDeviceId(a);
  const nb = normalizeBleDeviceId(b);
  if (na && nb) {
    return na === nb || na.endsWith(nb) || nb.endsWith(na);
  }
  return (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
}

function readU16(bytes: Uint8Array, offset: number, littleEndian = false): number {
  if (offset < 0 || offset + 1 >= bytes.length) return 0;
  return littleEndian
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];
}

export interface ParsedOkokReading {
  weightKg: number;
  impedanceOhm: number | null;
  isLocked: boolean;
  protocolName: string;
  /** Quanto maior, mais confiável (protocolo oficial > heurística). */
  confidence: number;
}

function isJunkBleName(deviceName: string): boolean {
  const n = (deviceName || '').toUpperCase();
  if (!n.trim() || n === 'BALANÇA SEM NOME' || n === 'BALANCA SEM NOME') {
    return false; // sem nome: decide pelo payload, não pelo rótulo
  }
  return /(?:^|[\[\]\s_-])(TV|WEBOS|AUDIO|HEADPHONE|EARBUD|WATCH|BAND|PHONE|GALAXY|IPHONE|IPAD|MACBOOK|LAPTOP|MOUSE|KEYBOARD|PRINTER|SPEAKER|ECHO|ALEXA|XIAOMI|HUAWEI|FITBIT|AIRPODS|CHROMECAST|FIRE\s?TV|ROKU|SOUNDBAR)(?:\b|$)/i.test(
    n
  ) || n.includes('WEBOS') || n.includes('SAMSUNG AU') || n.includes('[TV]') || n.includes('[LG]');
}

/** Nome típico de balança (OKOK mostra “Balança Bluetooth1”). */
export function isScaleLikeName(deviceName: string): boolean {
  if (isJunkBleName(deviceName)) return false;
  const n = (deviceName || '').toUpperCase();
  if (!n.trim() || n === 'BALANÇA SEM NOME' || n === 'BALANCA SEM NOME') {
    return false;
  }
  return (
    n.includes('OKOK') ||
    n.includes('CHIPSEA') ||
    n.includes('SCALE') ||
    n.includes('QN-SCALE') ||
    n.includes('QN_SCALE') ||
    n.includes('SENSSUN') ||
    n.includes('BODY FAT') ||
    n.includes('BODYFAT') ||
    n.includes('BALAN') ||
    n.includes('WEIGHT') ||
    /^CS[-_]?\d/i.test(deviceName) ||
    /^QN[-_]/i.test(deviceName)
  );
}

function hasChipseaHeader(mfgBytes: Uint8Array): boolean {
  if (mfgBytes.length < 3) return false;
  for (let i = 0; i < Math.min(mfgBytes.length - 1, 6); i++) {
    if (mfgBytes[i] === 0xca) return true;
  }
  return false;
}

function scoreReading(r: ParsedOkokReading): number {
  let score = r.confidence;
  if (r.isLocked) score += 40;
  if (r.impedanceOhm != null) score += 25;
  if (r.weightKg >= 30 && r.weightKg <= 200) score += 10;
  if (r.protocolName.includes('0xCA') || r.protocolName.includes('Chipsea')) {
    score += 20;
  }
  return score;
}

/**
 * Decodificador multiprotocolo para balanças BLE OKOK International / Chipsea / GATT 0x181D / 0x181B.
 * Avalia vários layouts e escolhe o candidato mais confiável (evita “peso fantasma”
 * quando a balança manda vários formatos de anúncio ao mesmo tempo).
 */
export function parseOkokAdvertisementBytes(
  mfgBytes: Uint8Array,
  serviceDataMap: Record<string, Uint8Array>,
  deviceName: string,
  offsetConfig: BleOffsetConfig
): ParsedOkokReading | null {
  const candidates: ParsedOkokReading[] = [];

  const pushCandidate = (
    weightKg: number,
    impedanceOhm: number | null,
    isLocked: boolean,
    protocolName: string,
    confidence: number
  ) => {
    if (weightKg < 8 || weightKg > 260) return;
    candidates.push({
      weightKg: Number(weightKg.toFixed(2)),
      impedanceOhm,
      isLocked,
      protocolName,
      confidence,
    });
  };

  // 1. Offset personalizado
  if (offsetConfig.useCustomOffset && mfgBytes.length >= 4) {
    const rawW = readU16(
      mfgBytes,
      offsetConfig.weightByteIndex,
      offsetConfig.littleEndian
    );
    const divisor =
      offsetConfig.weightDivisor > 0 ? offsetConfig.weightDivisor : 100;
    const weightKg = rawW / divisor;
    let imp: number | null = null;
    if (
      offsetConfig.impedanceByteIndex >= 0 &&
      offsetConfig.impedanceByteIndex + 1 < mfgBytes.length
    ) {
      const rawImp = readU16(
        mfgBytes,
        offsetConfig.impedanceByteIndex,
        offsetConfig.littleEndian
      );
      if (rawImp >= 100 && rawImp <= 1500) imp = rawImp;
    }
    pushCandidate(weightKg, imp, Boolean(imp && imp >= 150), 'Offset Personalizado', 95);
  }

  // 2. Chipsea / OKOK 0xCA
  if (mfgBytes.length >= 8) {
    const caIndexes: number[] = [];
    if (mfgBytes[0] === 0xca) caIndexes.push(0);
    if (mfgBytes.length > 2 && mfgBytes[2] === 0xca) caIndexes.push(2);
    // Alguns firmwares colocam 0xCA mais adiante
    for (let i = 1; i < Math.min(mfgBytes.length - 7, 6); i++) {
      if (mfgBytes[i] === 0xca && !caIndexes.includes(i)) caIndexes.push(i);
    }

    for (const caIdx of caIndexes) {
      if (mfgBytes.length < caIdx + 7) continue;
      const version = mfgBytes[caIdx + 1];

      if (version === 0x10 || version === 0x11 || version === 0x12) {
        const ctrl = mfgBytes[caIdx + 2];
        const decimals = (ctrl >> 1) & 0x03;
        const divisor = decimals === 1 ? 10 : decimals === 2 ? 1000 : 100;
        const isLocked = (ctrl & 0x01) === 1 || (ctrl & 0x20) !== 0;
        let rawWeight = readU16(mfgBytes, caIdx + 3, false);
        let weightKg = rawWeight / divisor;
        let rawImp = readU16(mfgBytes, caIdx + 5, false);

        if ((weightKg < 8 || weightKg > 250) && mfgBytes.length >= caIdx + 8) {
          const ctrlAlt = mfgBytes[caIdx + 3];
          rawWeight = readU16(mfgBytes, caIdx + 4, false);
          weightKg = rawWeight / 100;
          rawImp = readU16(mfgBytes, caIdx + 6, false);
          pushCandidate(
            weightKg,
            rawImp >= 120 && rawImp <= 1400 ? rawImp : null,
            (ctrlAlt & 0x01) === 1 || rawImp >= 150,
            `OKOK/Chipsea v1 (0xCA+${caIdx})`,
            90
          );
        } else {
          pushCandidate(
            weightKg,
            rawImp >= 120 && rawImp <= 1400 ? rawImp : null,
            isLocked || rawImp >= 150,
            `OKOK/Chipsea 0xCA v${version.toString(16)}`,
            92
          );
        }
      }

      if (version === 0x20 && mfgBytes.length >= caIdx + 10) {
        const ctrl = mfgBytes[caIdx + 4];
        const rawW = readU16(mfgBytes, caIdx + 5, false);
        const rawImp = readU16(mfgBytes, caIdx + 7, false);
        const wKg = rawW > 3000 ? rawW / 100 : rawW / 10;
        const impOhm = rawImp > 1500 ? Math.round(rawImp / 10) : rawImp;
        pushCandidate(
          wKg,
          impOhm >= 120 && impOhm <= 1400 ? impOhm : null,
          (ctrl & 0x01) === 1 || impOhm >= 150,
          'OKOK/Chipsea v2.0',
          88
        );
      }

      // Layout genérico após 0xCA: tenta peso BE/100 e BE/10 em offsets +2..+6
      for (const wOff of [2, 3, 4, 5]) {
        if (caIdx + wOff + 1 >= mfgBytes.length) continue;
        for (const div of [100, 10]) {
          const w = readU16(mfgBytes, caIdx + wOff, false) / div;
          const impOff = caIdx + wOff + 2;
          const rawImp =
            impOff + 1 < mfgBytes.length
              ? readU16(mfgBytes, impOff, false)
              : 0;
          pushCandidate(
            w,
            rawImp >= 120 && rawImp <= 1400 ? rawImp : null,
            rawImp >= 150,
            `OKOK 0xCA gen +${wOff}/${div}`,
            55
          );
        }
      }
    }
  }

  // 3. Heurística por nome (Balança Bluetooth / OKOK / etc.)
  if (isScaleLikeName(deviceName) && mfgBytes.length >= 6) {
    const layouts: [number, number, boolean, number][] = [
      [2, 100, false, 4],
      [2, 100, true, 4],
      [3, 100, false, 5],
      [4, 100, false, 6],
      [2, 10, false, 4],
      [2, 200, true, 4],
    ];
    for (const [wIdx, div, le, impIdx] of layouts) {
      if (wIdx + 1 >= mfgBytes.length) continue;
      const w = readU16(mfgBytes, wIdx, le) / div;
      const imp =
        impIdx + 1 < mfgBytes.length ? readU16(mfgBytes, impIdx, le) : 0;
      pushCandidate(
        w,
        imp >= 150 && imp <= 1300 ? imp : null,
        imp >= 150,
        `OKOK Adv [${wIdx}${le ? 'LE' : 'BE'}/${div}]`,
        40
      );
    }
  }

  // 4. GATT service data
  for (const [uuid, sBytes] of Object.entries(serviceDataMap)) {
    const u = uuid.toLowerCase();
    if (u.includes('181d') && sBytes.length >= 3) {
      const flags = sBytes[0];
      const isImperial = (flags & 0x01) !== 0;
      const raw = readU16(sBytes, 1, true);
      const weightKg = isImperial ? raw * 0.01 * 0.453592 : raw * 0.005;
      pushCandidate(weightKg, null, true, 'BLE GATT Weight Scale (0x181D)', 85);
    }
    if (u.includes('181b') && sBytes.length >= 13) {
      const rawImp = readU16(sBytes, 9, true) * 0.1;
      const rawW = readU16(sBytes, 11, true) * 0.005;
      pushCandidate(
        rawW,
        rawImp >= 120 && rawImp <= 1400 ? Math.round(rawImp) : null,
        true,
        'BLE GATT Body Comp (0x181B)',
        85
      );
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => scoreReading(b) - scoreReading(a));
  return candidates[0];
}

export async function requestAndroidBlePermissions(): Promise<{
  granted: boolean;
  message: string;
}> {
  if (Platform.OS !== 'android') {
    return { granted: true, message: 'OK' };
  }

  try {
    const apiLevel =
      typeof Platform.Version === 'number' ? Platform.Version : 33;

    if (apiLevel >= 31) {
      const results = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      ]);

      const scanOk =
        results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] ===
        PermissionsAndroid.RESULTS.GRANTED;
      const connectOk =
        results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] ===
        PermissionsAndroid.RESULTS.GRANTED;

      if (!scanOk || !connectOk) {
        return {
          granted: false,
          message:
            'Permissões de Bluetooth (Dispositivos Próximos) negadas. Ative nas configurações do Android.',
        };
      }
      return { granted: true, message: 'Permissões BLE concedidas' };
    }

    const locRes = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
    );
    if (locRes !== PermissionsAndroid.RESULTS.GRANTED) {
      return {
        granted: false,
        message:
          'Permissão de Localização é exigida pelo Android 9-11 para escanear balanças BLE.',
      };
    }
    return { granted: true, message: 'Permissões BLE concedidas' };
  } catch (err: any) {
    return {
      granted: false,
      message: err?.message || 'Falha ao solicitar permissões Bluetooth.',
    };
  }
}

class OkokBleScannerService {
  private manager: BleManager | null = null;
  private isScanning = false;
  private recentWeights: { weight: number; ts: number; score: number }[] = [];

  private ensureManager(): BleManager {
    if (!this.manager) {
      this.manager = new BleManager();
    }
    return this.manager;
  }

  private pickStableWeight(): {
    weightKg: number;
    impedanceOhm: number | null;
    /** Peso de consenso para mostrar enquanto estabiliza. */
    preview: boolean;
    stabilized: boolean;
  } | null {
    const now = Date.now();
    // Janela maior: a OKOK sobe o peso aos poucos até o total
    this.recentWeights = this.recentWeights.filter((w) => now - w.ts < 8000);
    if (this.recentWeights.length < 4) return null;

    // Agrupa em buckets de 0,1 kg e pega o mais votado (ignora sinais “loucos”)
    const buckets = new Map<
      number,
      { count: number; sum: number; score: number }
    >();
    for (const item of this.recentWeights) {
      const key = Math.round(item.weight * 10);
      const prev = buckets.get(key) || { count: 0, sum: 0, score: 0 };
      prev.count += 1;
      prev.sum += item.weight;
      prev.score += item.score;
      buckets.set(key, prev);
    }

    let bestKey = -1;
    let bestCount = 0;
    let bestScore = -1;
    for (const [key, val] of buckets) {
      if (
        val.count > bestCount ||
        (val.count === bestCount && val.score > bestScore)
      ) {
        bestKey = key;
        bestCount = val.count;
        bestScore = val.score;
      }
    }
    if (bestKey < 0 || bestCount < 3) return null;

    const winner = buckets.get(bestKey)!;
    const weightKg = Number((winner.sum / winner.count).toFixed(2));
    const inBucket = this.recentWeights
      .filter((w) => Math.round(w.weight * 10) === bestKey)
      .sort((a, b) => a.ts - b.ts);
    const oldestInBucket = inBucket[0];
    const newestInBucket = inBucket[inBucket.length - 1];
    const heldMs = oldestInBucket ? now - oldestInBucket.ts : 0;

    // Últimas leituras precisam estar no platô (peso total, não subindo)
    const recentTail = this.recentWeights
      .slice(-6)
      .map((w) => w.weight);
    const plateau =
      recentTail.length >= 5 &&
      recentTail.every((w) => Math.abs(w - weightKg) <= 0.15);

    // Ainda subindo? (máximo recente bem acima do consenso antigo)
    const maxRecent = Math.max(...this.recentWeights.slice(-8).map((w) => w.weight));
    const stillClimbing = maxRecent - weightKg > 0.25;

    const stabilized =
      !stillClimbing &&
      plateau &&
      bestCount >= 6 &&
      heldMs >= 2500 &&
      newestInBucket != null &&
      now - newestInBucket.ts <= 1500;

    return {
      weightKg,
      impedanceOhm: null,
      preview: true,
      stabilized,
    };
  }

  async startPassiveScan(params: {
    diagnosticMode: boolean;
    offsetConfig: BleOffsetConfig;
    preferredDeviceId?: string | null;
    preferredDeviceName?: string | null;
    discoveryMode?: boolean;
    onDeviceFound?: (device: {
      deviceId: string;
      deviceName: string;
      rssi: number;
      looksLikeScale: boolean;
    }) => void;
    onLiveWeight: (reading: {
      weightKg: number;
      impedanceOhm: number | null;
      stabilized: boolean;
      deviceName: string;
      deviceId: string;
      rawHex: string;
      protocolName: string;
    }) => void;
    onRawPacket: (packet: BleRawPacketLog) => void;
    onError: (msg: string) => void;
  }): Promise<void> {
    this.stopScan();
    this.recentWeights = [];

    const perm = await requestAndroidBlePermissions();
    if (!perm.granted) {
      params.onError(perm.message);
      return;
    }

    let mgr: BleManager;
    try {
      mgr = this.ensureManager();
    } catch {
      params.onError(
        'Bluetooth da balança indisponível neste app. Instale a versão completa do Vcad.'
      );
      return;
    }

    try {
      const btState = await mgr.state();
      if (btState !== State.PoweredOn) {
        params.onError(
          'Bluetooth desligado. Ligue o Bluetooth e tente de novo.'
        );
        return;
      }
    } catch (e: any) {
      params.onError(e?.message || 'Não foi possível verificar o Bluetooth.');
      return;
    }

    this.isScanning = true;
    const preferredId = (params.preferredDeviceId || '').trim();
    const preferredName = (params.preferredDeviceName || '').trim().toLowerCase();
    const seenDiscovery = new Set<string>();

    mgr.startDeviceScan(
      null,
      { allowDuplicates: true, scanMode: 2 },
      (error, device: Device | null) => {
        if (error) {
          this.isScanning = false;
          params.onError(error.message || 'Erro ao procurar a balança.');
          return;
        }
        if (!device) return;

        const mfgBytes = device.manufacturerData
          ? decodeBase64ToBytes(device.manufacturerData)
          : new Uint8Array(0);

        const serviceBytesMap: Record<string, Uint8Array> = {};
        const serviceHexParts: string[] = [];
        if (device.serviceData) {
          for (const [uuid, b64] of Object.entries(device.serviceData)) {
            if (b64) {
              const sb = decodeBase64ToBytes(b64);
              serviceBytesMap[uuid] = sb;
              serviceHexParts.push(`${uuid.slice(0, 8)}:${bytesToHex(sb)}`);
            }
          }
        }

        const deviceId = device.id;
        const rawName = (device.name || device.localName || '').trim();
        const devName = rawName || 'Balança sem nome';
        const nameLower = devName.toLowerCase();
        const nameLooksScale = isScaleLikeName(devName);
        const junkName = isJunkBleName(devName);

        if (junkName && !params.diagnosticMode) {
          return;
        }

        const matchesPreferredId =
          preferredId.length > 0 && bleDeviceIdsMatch(deviceId, preferredId);
        const matchesPreferredName =
          preferredName.length > 0 &&
          (nameLower.includes(preferredName) ||
            preferredName.includes(nameLower) ||
            (preferredName.includes('balan') && nameLooksScale));

        if (preferredId && !matchesPreferredId && !matchesPreferredName) {
          if (!params.diagnosticMode) return;
        }

        if (mfgBytes.length === 0 && serviceHexParts.length === 0) {
          // Só lista por nome claro de balança (ex.: “Balança Bluetooth1”)
          if (
            params.discoveryMode &&
            params.onDeviceFound &&
            nameLooksScale
          ) {
            if (!seenDiscovery.has(deviceId)) {
              seenDiscovery.add(deviceId);
            }
            params.onDeviceFound({
              deviceId,
              deviceName: devName,
              rssi: device.rssi ?? -99,
              looksLikeScale: true,
            });
          }
          return;
        }

        const mfgHex = mfgBytes.length > 0 ? bytesToHex(mfgBytes) : '—';
        const srvHex =
          serviceHexParts.length > 0 ? serviceHexParts.join(' | ') : '—';

        const parsed = parseOkokAdvertisementBytes(
          mfgBytes,
          serviceBytesMap,
          rawName || (hasChipseaHeader(mfgBytes) ? 'OKOK' : ''),
          params.offsetConfig
        );

        // Cadastro: NÃO lista TV/beacon genérico — só nome de balança,
        // header Chipsea 0xCA, ou pacote que já parseou peso.
        const discoveryWorthListing =
          nameLooksScale ||
          Boolean(parsed) ||
          hasChipseaHeader(mfgBytes);

        if (
          params.discoveryMode &&
          params.onDeviceFound &&
          discoveryWorthListing
        ) {
          if (!seenDiscovery.has(deviceId)) {
            seenDiscovery.add(deviceId);
          }
          params.onDeviceFound({
            deviceId,
            deviceName: parsed
              ? rawName || 'Balança OKOK'
              : devName,
            rssi: device.rssi ?? -99,
            looksLikeScale: true,
          });
        }

        let isStabilized = false;
        let displayWeight = parsed?.weightKg;
        let displayImp = parsed?.impedanceOhm ?? null;
        let protocolName = parsed?.protocolName || 'Não reconhecido';

        if (parsed) {
          const now = Date.now();
          this.recentWeights.push({
            weight: parsed.weightKg,
            ts: now,
            score: scoreReading(parsed),
          });

          const consensus = this.pickStableWeight();
          if (consensus) {
            // Mostra o consenso (peso total em formação), não o pacote solto
            displayWeight = consensus.weightKg;
            if (Math.abs(parsed.weightKg - consensus.weightKg) <= 0.15) {
              displayImp = parsed.impedanceOhm;
            }
            // Só estável com platô no tempo — evita salvar peso ainda subindo
            isStabilized = consensus.stabilized;
          }
        }

        if (params.diagnosticMode || parsed) {
          const nowDate = new Date();
          const ts = `${String(nowDate.getHours()).padStart(2, '0')}:${String(
            nowDate.getMinutes()
          ).padStart(2, '0')}:${String(nowDate.getSeconds()).padStart(2, '0')}`;

          params.onRawPacket({
            timestamp: ts,
            deviceId,
            deviceName: devName,
            rssi: device.rssi ?? -99,
            manufacturerHex: mfgHex,
            serviceDataHex: srvHex,
            parsedWeightKg: displayWeight ?? null,
            parsedImpedanceOhm: displayImp,
            isStabilized,
            protocolDetected: protocolName,
          });
        }

        if (parsed && displayWeight != null) {
          params.onLiveWeight({
            weightKg: displayWeight,
            impedanceOhm: displayImp,
            stabilized: isStabilized,
            deviceName: devName,
            deviceId,
            rawHex: mfgHex !== '—' ? mfgHex : srvHex,
            protocolName,
          });
        }
      }
    );
  }

  stopScan(): void {
    if (this.manager && this.isScanning) {
      try {
        this.manager.stopDeviceScan();
      } catch {
        // ignore
      }
    }
    this.isScanning = false;
  }
}

export const okokBleScanner = new OkokBleScannerService();
