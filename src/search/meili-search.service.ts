import { Inject, Injectable } from '@nestjs/common'
import { ConfigType } from '@nestjs/config'
import meilisearchConfig from '../config/meilisearch.config'
import {
  EnqueuedTaskPromise,
  Index,
  Meilisearch,
  MeilisearchApiError,
  SearchParams,
  Settings,
} from 'meilisearch'
import Debug from 'debug'
import deepEqual from 'deep-equal'

const debug = Debug('app:search:meili')

export type MessageIndex = {
  id: string
  messageId: number
  chatId: string
  fromId: string
  fromName: string
  /** searchable text */
  text: string
  raw: any
  from: 'import' | 'bot'
  timestamp: number
  ocr?: any
}

export type OptionalTextMessageIndex = Omit<MessageIndex, 'text'> & {
  text: string | undefined
}

@Injectable()
export class MeiliSearchService {
  private client: Meilisearch
  private indexPrefix: string
  private messagesIndex: Index<MessageIndex>

  public constructor(
    @Inject(meilisearchConfig.KEY)
    msConfig: ConfigType<typeof meilisearchConfig>,
  ) {
    this.client = new Meilisearch(msConfig)
    this.indexPrefix = msConfig.indexPrefix
    this.messagesIndex = this.client.index<MessageIndex>(
      `${this.indexPrefix}messages`,
    )
  }

  public async migrate(): Promise<void> {
    const settings: Settings = {
      searchableAttributes: ['text'],
      filterableAttributes: ['chatId', 'fromId', 'timestamp'],
      sortableAttributes: ['timestamp'],
      synonyms: {
        妈: ['🐴', '马'],
        草: ['🌿', '艹', '操', '肏'],
        CF: ['CloudFlare', 'Cloud Flare'],
        CloudFlare: ['CF'],
      },
    }
    const rankingRules = [
      'words',
      'sort',
      'typo',
      'proximity',
      'exactness',
      'timestamp:desc',
    ]

    try {
      const index = await this.client.getIndex(this.messagesIndex.uid)
      if (index.primaryKey == null) {
        await this.waitForMigration(
          this.client.updateIndex(this.messagesIndex.uid, {
            primaryKey: 'id',
          }),
        )
      }
    } catch (e) {
      if (
        !(e instanceof MeilisearchApiError) ||
        e.cause?.code !== 'index_not_found'
      ) {
        throw e
      }
      await this.waitForMigration(
        this.client.createIndex(this.messagesIndex.uid, {
          primaryKey: 'id',
        }),
      )
    }
    await this.messagesIndex.fetchInfo()

    const currentSettings = await this.messagesIndex.getSettings()
    for (const key of Object.keys(settings)) {
      if (!deepEqual(currentSettings[key], settings[key])) {
        await this.waitForMigration(this.messagesIndex.updateSettings(settings))
        break
      }
    }

    const currentRankingRules = await this.messagesIndex.getRankingRules()
    if (!deepEqual(currentRankingRules, rankingRules)) {
      await this.waitForMigration(
        this.messagesIndex.updateRankingRules(rankingRules),
      )
    }
  }

  private async waitForMigration(request: EnqueuedTaskPromise) {
    const task = await request.waitTask()
    if (task.status !== 'succeeded') {
      throw new Error(
        `Meilisearch migration task ${task.uid} ${task.status}: ${task.error?.message}`,
      )
    }
  }

  public async multiSearch(chatId: string, queries: SearchParams[]) {
    const result = await this.client.multiSearch({
      queries: queries.map((query) => ({
        ...query,
        indexUid: this.messagesIndex.uid,
      })),
    })
    return {
      ...result,
      results: result.results.map((hit) => ({ ...hit, indexUid: chatId })),
    }
  }

  public async importMessages(messages: MessageIndex[]): Promise<void> {
    debug('importing messages', messages)
    await this.messagesIndex.addDocuments(messages)
  }

  public async search(query: string, chatId?: string, fromId?: string) {
    const result = await this.messagesIndex.search<MessageIndex>(query, {
      filter: [
        ...[!chatId ? [] : [`chatId = ${chatId}`]],
        ...[!fromId ? [] : [`fromId = ${fromId}`]],
      ],
    })

    debug(`Query ${query} with chatId ${chatId} and ${fromId}:`, result)
    return result
  }

  public getMessagesIndex() {
    return this.messagesIndex
  }
}
