import { describe, expect, it } from 'vitest'
import { urlDeAutorizacao } from './redes'

// spec: blog-publicar-nas-redes; plano blog-redes S1 AC 6, door 1.

describe('urlDeAutorizacao', () => {
  it('aponta para o diálogo v27.0 da Meta com client_id, redirect_uri, state e os cinco scopes', () => {
    const url = new URL(urlDeAutorizacao({ appId: '1234567890', origem: 'https://blog-admin.unumpeople.com.br', state: 'abc-state' }))
    expect(`${url.origin}${url.pathname}`).toBe('https://www.facebook.com/v27.0/dialog/oauth')
    expect(url.searchParams.get('client_id')).toBe('1234567890')
    expect(url.searchParams.get('redirect_uri')).toBe('https://blog-admin.unumpeople.com.br/configuracoes/redes/callback')
    expect(url.searchParams.get('state')).toBe('abc-state')
    expect(url.searchParams.get('scope')).toBe(
      'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish',
    )
  })
})
