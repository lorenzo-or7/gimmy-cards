/** Server error codes -> human messages (pt-BR). */
const MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: 'Entre na sua conta para continuar.',
  FORBIDDEN: 'Sua conta não tem acesso a esta área.',
  INVALID_REQUEST: 'Pedido inválido. Atualize a página e tente de novo.',
  INVALID_AMOUNT: 'Confira os valores: use números positivos.',
  INVALID_DATE: 'Confira a data informada.',
  INVALID_CATEGORY: 'Escolha uma categoria: Envios, Compra de produtos ou Outros.',
  USE_ACQUISITION: 'Compra de estoque é registrada em Aquisições, não como despesa.',
  INVALID_QUANTITY: 'Quantidade inválida.',
  INVALID_TRANSITION: 'Esta mudança de situação não é permitida para esta carta.',
  NOT_FOUND: 'Registro não encontrado.',
  NAME_REQUIRED: 'Informe o nome.',
  NO_ITEMS: 'Selecione ao menos um item.',
  NO_GIVEN: 'Selecione ao menos um item entregue.',
  NO_RECEIVED: 'Adicione ao menos um item recebido.',
  TOO_MANY_UNITS: 'Quantidade acima do limite por operação.',
  DUPLICATE_UNIT: 'A mesma unidade foi selecionada duas vezes.',
  UNIT_UNAVAILABLE: 'Uma das cartas selecionadas não está mais disponível. Atualize a lista: outra pessoa pode ter registrado essa operação.',
  UNIT_LOCKED: 'O custo só pode ser corrigido enquanto a carta está em estoque.',
  UNITS_ALREADY_USED: 'Algumas cartas desta entrada já foram vendidas, trocadas ou baixadas. Cancele essas operações antes.',
  ALREADY_CANCELLED: 'Esta operação já foi cancelada.',
  REASON_REQUIRED: 'Informe o motivo (mínimo de 3 letras).',
  USER_NOT_FOUND: 'Nenhuma conta com este e-mail. A pessoa precisa ser convidada no Supabase antes.',
  CANNOT_REVOKE_SELF: 'Você não pode remover o seu próprio acesso.',
  CATEGORY_REQUIRED: 'Escolha a categoria do produto selado.',
  CONDITION_REQUIRED: 'Escolha a condição da carta.',
  CASH_BOTH_WAYS: 'Escolha uma direção para o dinheiro: vocês pagaram ou receberam, não as duas.',
  INVALID_IMAGE: 'A imagem precisa vir da TCGdex ou ser enviada por vocês.',
  PRICE_REQUIRED: 'Informe um preço de anúncio maior que zero.',
  LISTING_PRICE_REQUIRED: 'Informe o preço de anúncio de cada item marcado para anunciar, ou desmarque a opção. Nada foi registrado.',
  INVALID_PHONE: 'Informe o WhatsApp com DDI e DDD, por exemplo +55 41 99132-1991.',
  INVALID_URL: 'Use o link do perfil, por exemplo https://www.instagram.com/gimmycards/.',
  INVALID_UNIT: 'Escolha uma unidade deste item, na mesma condição e ainda em estoque.',
  NOT_AVAILABLE: 'Não há unidade disponível para anunciar. Reservadas e vendidas não entram no marketplace.',
}

export class AppError extends Error {
  code: string
  constructor(code: string, message?: string) {
    super(message ?? MESSAGES[code] ?? code)
    this.code = code
  }
}

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e
  const raw = (e as { message?: string })?.message ?? String(e)
  // longest match wins (USER_NOT_FOUND before NOT_FOUND)
  const code = Object.keys(MESSAGES).filter((k) => raw.includes(k)).sort((x, y) => y.length - x.length)[0]
  if (code) return new AppError(code)
  if (/Failed to fetch|NetworkError|network/i.test(raw)) {
    return new AppError('NETWORK', 'Sem conexão com o servidor. Verifique sua internet; nada foi registrado.')
  }
  if (/Invalid login credentials/i.test(raw)) return new AppError('LOGIN', 'E-mail ou senha incorretos.')
  if (/Email not confirmed/i.test(raw)) return new AppError('EMAIL', 'Confirme seu e-mail pelo link que enviamos.')
  if (/already registered|already exists/i.test(raw)) return new AppError('EXISTS', 'Este e-mail já tem cadastro. Tente entrar.')
  if (/Password should be/i.test(raw)) return new AppError('WEAK', 'A senha precisa de pelo menos 8 caracteres.')
  return new AppError('UNKNOWN', 'Algo deu errado. Tente novamente em instantes.')
}

export const errorMessage = (e: unknown) => toAppError(e).message
