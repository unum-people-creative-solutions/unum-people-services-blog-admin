// Estado que a API grava para cada imagem enviada (GET /admin/blog/media/{id}) e as frases do painel.

export type StatusDaImagem = 'processando' | 'pronta' | 'recusada' | 'erro'

export interface EstadoDaImagem {
  status: StatusDaImagem
  motivo?: string
}

const FRASE_DA_FALHA = 'houve uma falha no processamento. Envie a imagem de novo.'

const FRASES: Record<string, string> = {
  type: 'o arquivo não é uma imagem JPEG, PNG ou WebP. Envie outra.',
  size: 'o arquivo passa de 10 MB. Envie outra.',
  pixels: 'a imagem passa de 25 megapixels. Envie outra.',
  decode: 'o arquivo está corrompido ou não pôde ser lido. Envie outra.',
  falha: FRASE_DA_FALHA,
}

export const MENSAGEM_DEMORA = 'A imagem está demorando para ficar pronta. Envie de novo ou tente mais tarde.'

/** Um motivo que o painel não conhece (ou ausente) diz o mesmo que `falha`. */
export function fraseDoMotivo(motivo: string | undefined): string {
  return (motivo !== undefined && Object.hasOwn(FRASES, motivo) ? FRASES[motivo] : undefined) ?? FRASE_DA_FALHA
}

export function mensagemDeRecusa(motivo: string | undefined): string {
  return `Não foi possível usar esta imagem: ${fraseDoMotivo(motivo)}`
}

const URL_DA_CDN = /^https:\/\/[^/]+\/optimized\/[^/]+\/([^/]+)\.webp$/

/** O id da imagem numa URL `https://<host>/optimized/<conta>/<id>.webp`; outra URL não tem estado a consultar. */
export function idDaUrlDaCdn(url: string): string | null {
  return URL_DA_CDN.exec(url)?.[1] ?? null
}

/** A frase do motivo para uma imagem que já estava salva: pede para trocar, não para enviar outra. */
export function fraseDaImagemSalva(motivo: string | undefined): string {
  return fraseDoMotivo(motivo).replace('Envie outra.', 'Troque a imagem.')
}
