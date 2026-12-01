import { MeiliSearchService } from './meili-search.service'
import { SearchController } from './search.controller'
import { TokenService } from '../token/token.service'

const chatId = 'supergroup123'
const tokenService = new TokenService({
  jwtSecret: 'local-test-secret',
  importToken: '',
})
const token = tokenService.sign({ chatId, userId: 1 })

function createController() {
  const service = new MeiliSearchService({
    host: 'http://localhost:7700',
    apiKey: '',
    indexPrefix: '',
  })
  const multiSearch = jest
    .spyOn(service, 'multiSearch')
    .mockResolvedValue({ results: [] })
  return {
    controller: new SearchController(service, tokenService),
    multiSearch,
  }
}

test('scopes all browser queries to the authenticated chat', async () => {
  const { controller, multiSearch } = createController()
  await controller.meilisearchMultiSearch(`Bearer ${token}`, {
    queries: [
      {
        indexUid: chatId,
        q: 'example',
        filter: 'chatId = other',
        attributesToRetrieve: ['raw'],
      },
    ],
  })
  expect(multiSearch).toHaveBeenCalledWith(chatId, [
    expect.objectContaining({
      q: 'example',
      filter: [`chatId = ${chatId}`],
      attributesToRetrieve: expect.arrayContaining(['id', 'text']),
    }),
  ])
  expect(multiSearch.mock.calls[0][1][0].attributesToRetrieve).not.toContain(
    'raw',
  )
})

test('does not issue any search if one query targets another chat', async () => {
  const { controller, multiSearch } = createController()
  await expect(
    controller.meilisearchMultiSearch(`Bearer ${token}`, {
      queries: [{ indexUid: chatId }, { indexUid: 'supergroup456' }],
    }),
  ).rejects.toMatchObject({ status: 403 })
  expect(multiSearch).not.toHaveBeenCalled()
})
