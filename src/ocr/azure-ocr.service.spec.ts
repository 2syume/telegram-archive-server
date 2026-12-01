import { AzureOCRService } from './azure-ocr.service'
import { readFile } from 'fs/promises'

let azureOCR: AzureOCRService
let image: Buffer

const describeLive =
  process.env.AZURE_ENDPOINT && process.env.AZURE_CREDENTIALS
    ? describe
    : describe.skip

describeLive('Azure OCR integration', () => {
  beforeEach(async () => {
    azureOCR = new AzureOCRService({
      enable: true,
      driver: 'azure',
      endpoint: process.env.AZURE_ENDPOINT,
      credentials: process.env.AZURE_CREDENTIALS,
    })
    image = await readFile('docs/assets/search-ui.jpg')
  })

  test('simple ocr', async () => {
    const result = await azureOCR.recognize(image)
    const texts = result.map((x) => x.text).join('\n')
    expect(texts).toContain('搜索界面')
    expect(texts).toContain('Telegram')
    expect(texts).toContain('Archive')
    expect(texts).toContain('Server')
    expect(texts).toContain('宣传图')
  })
})

test('submits image bytes and maps the Azure Read result', async () => {
  const image = Buffer.from('sample')
  const boundingPolygon = [
    { x: 1, y: 2 },
    { x: 3, y: 4 },
  ]
  const request = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      Response.json({
        readResult: {
          blocks: [{ lines: [{ text: 'sample', boundingPolygon }] }],
        },
      }),
    )
  try {
    const service = new AzureOCRService({
      enable: true,
      driver: 'azure',
      endpoint: 'https://example.invalid',
      credentials: 'test-key',
    })
    await expect(service.recognize(image)).resolves.toEqual([
      { text: 'sample', vertices: boundingPolygon },
    ])
    expect(request).toHaveBeenCalledWith(
      new URL(
        'https://example.invalid/computervision/imageanalysis:analyze?api-version=2024-02-01&features=read',
      ),
      expect.objectContaining({ method: 'POST', body: image }),
    )
  } finally {
    request.mockRestore()
  }
})
