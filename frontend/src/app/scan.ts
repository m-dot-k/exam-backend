/** Открыть камеру и прочитать QR. Разрешение на камеру система спрашивает здесь же. */
export async function scanQr(): Promise<string> {
  // библиотека сканера тяжёлая — загружается только при сканировании, сайту она не нужна
  const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } = await import('@capacitor/barcode-scanner')
  const result = await CapacitorBarcodeScanner.scanBarcode({
    hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
    scanInstructions: 'Наведите камеру на QR-код теста',
  })
  return result.ScanResult
}
