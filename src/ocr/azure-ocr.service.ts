import type { OCRService, OCRResponse } from './ocr.service'
import { Inject, Injectable } from '@nestjs/common'
import ocrConfig from '../config/ocr.config'
import { ConfigType } from '@nestjs/config'

type AzureReadResult = {
  readResult: {
    blocks: {
      lines: { text: string; boundingPolygon: { x: number; y: number }[] }[]
    }[]
  }
}

@Injectable()
export class AzureOCRService implements OCRService {
  private readonly endpoint: URL
  private readonly credentials: string

  public constructor(
    @Inject(ocrConfig.KEY) ocrCfg: ConfigType<typeof ocrConfig>,
  ) {
    if (!ocrCfg.endpoint || !ocrCfg.credentials) {
      throw new Error('Azure OCR requires OCR_ENDPOINT and OCR_CREDENTIALS')
    }
    this.endpoint = new URL(
      '/computervision/imageanalysis:analyze',
      ocrCfg.endpoint,
    )
    this.endpoint.search = new URLSearchParams({
      'api-version': '2024-02-01',
      features: 'read',
    }).toString()
    this.credentials = ocrCfg.credentials
  }

  public async recognize(image: Uint8Array): Promise<OCRResponse> {
    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Ocp-Apim-Subscription-Key': this.credentials,
      },
      body: Buffer.from(image),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      throw new Error(`Azure OCR failed: HTTP ${response.status}`)
    }

    const { readResult } = (await response.json()) as AzureReadResult
    return readResult.blocks.flatMap(({ lines }) =>
      lines.map(({ text, boundingPolygon }) => ({
        text,
        vertices: boundingPolygon,
      })),
    )
  }
}
