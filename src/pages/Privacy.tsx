import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '@/app/providers'
import { Logo, ThemeToggle } from '@/components/layout/Chrome'

/** Fields the Gimmy Cards team still has to provide. Shown as-is, never invented. */
const PENDING = (label: string) => <mark className="rounded bg-warning-soft px-1 text-warning">[A PREENCHER: {label}]</mark>

const UPDATED = '26/11/2026'

/**
 * Privacy policy of the marketplace and the private system. Readable before login; it describes
 * only what the code actually does. Pending legal facts are marked, not invented.
 */
export default function Privacy() {
  const { session } = useAuth()
  return (
    <div className="min-h-dvh px-4 py-6 sm:py-10">
      <div className="mx-auto flex max-w-[760px] items-center justify-between pb-6">
        <Logo size="sm" />
        <ThemeToggle variant="icon" />
      </div>
      <main className="mx-auto max-w-[760px] rounded-[28px] border border-line-strong bg-bg-elevated p-6 shadow-pop sm:p-10">
        <Link to={session ? '/configuracoes' : '/'} className="mb-6 inline-flex items-center gap-1.5 text-[14px] font-medium text-muted hover:text-ink">
          <ArrowLeft aria-hidden className="size-4" /> {session ? 'Voltar às configurações' : 'Voltar à loja'}
        </Link>
        <h1 className="text-[2rem] leading-tight font-bold">Política de privacidade</h1>
        <p className="mt-2 text-[15px] text-muted">Marketplace público e sistema interno de gestão da Gimmy Cards. Última atualização: {UPDATED}.</p>
        <p className="mt-4 rounded-2xl bg-warning-soft p-4 text-[14px] text-warning">
          Texto inicial preparado pela equipe técnica. Os campos marcados precisam ser preenchidos pela Gimmy Cards, e o documento deve passar por revisão jurídica antes do uso em produção.
        </p>

        <div className="mt-8 space-y-8 text-[15px] leading-relaxed [&_h2]:mb-2 [&_h2]:text-[1.15rem] [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5 [&_ul]:text-muted [&_p]:text-muted">
          <section>
            <h2>1. Quem é o responsável</h2>
            <p>Gimmy Cards, comunidade e loja de cartas colecionáveis de Curitiba/PR. Razão social: {PENDING('razão social')}. CNPJ: {PENDING('CNPJ, se houver')}. Endereço: {PENDING('endereço')}.</p>
          </section>
          <section>
            <h2>2. O que é o site</h2>
            <ul>
              <li><b>Marketplace público:</b> vitrine de cartas e produtos selados, com preços anunciados, informações sobre sorteios e um carrinho que monta uma mensagem para o WhatsApp. Não tem cadastro de clientes, login de visitantes, pagamento nem checkout.</li>
              <li><b>Área da equipe:</b> ferramenta interna, usada só pelos administradores para controlar estoque, compras, trocas, vendas, despesas e o resultado financeiro.</li>
            </ul>
          </section>
          <section>
            <h2>3. Quais dados pessoais são tratados</h2>
            <p className="mb-2"><b className="text-ink">Visitantes do marketplace</b></p>
            <ul>
              <li>O site não pede nome, e-mail, telefone ou endereço de visitantes e não cria contas para eles.</li>
              <li>O carrinho fica salvo só no seu navegador (armazenamento local). Ele não é enviado à Gimmy Cards e não fica no nosso banco de dados.</li>
              <li>Ao tocar em “Solicitar pelo WhatsApp”, o site abre o WhatsApp com uma mensagem pronta com os itens do carrinho. Nada é enviado sem você confirmar o envio no aplicativo. A partir daí, a conversa e os dados do seu WhatsApp seguem a política do WhatsApp (Meta).</li>
              <li>As imagens de muitas cartas são carregadas do serviço TCGdex (assets.tcgdex.net). Como acontece com qualquer imagem externa, esse serviço recebe dados técnicos da conexão, como o endereço IP.</li>
              <li>Registros técnicos de acesso (como IP e data) podem ser mantidos pelo provedor de hospedagem: {PENDING('provedor de hospedagem e prazo dos registros de acesso')}.</li>
            </ul>
            <p className="mt-4 mb-2"><b className="text-ink">Administradores</b></p>
            <ul>
              <li>Dos administradores: nome, e-mail de acesso e senha (guardada pelo provedor de autenticação de forma criptografada; o sistema não tem acesso a ela).</li>
              <li>Registro de operações: quem cadastrou, editou, vendeu, comprou, trocou ou cancelou algo, com data e hora.</li>
              <li>Buscas de cartas feitas na entrada rápida são enviadas à API pública da TCGdex (só o código ou o nome digitado; nenhum dado pessoal).</li>
            </ul>
            <p className="mt-2">Cookies e armazenamento: o site não usa cookies de publicidade nem de análise de audiência. Guarda no navegador apenas o tema claro/escuro, o carrinho, preferências de tela da equipe e, para administradores, a sessão de login.</p>
            <p className="mt-2">O sistema não pede CPF, endereço, telefone ou dados de compradores e vendedores. Descrições e observações são campos livres: evite escrever dados pessoais de terceiros nesses campos.</p>
          </section>
          <section>
            <h2>4. Bases legais (LGPD, Lei nº 13.709/2018)</h2>
            <ul>
              <li>Dados de acesso dos administradores: execução do contrato ou da relação de trabalho/colaboração com a Gimmy Cards (art. 7º, V) e legítimo interesse na segurança do sistema (art. 7º, IX).</li>
              <li>Registro de operações: legítimo interesse em manter controle financeiro e rastreabilidade (art. 7º, IX) e cumprimento de obrigações legais de guarda de registros, quando aplicável (art. 7º, II).</li>
              <li>Contato pelo WhatsApp iniciado pelo visitante: procedimentos preliminares de um contrato de compra a pedido do titular (art. 7º, V).</li>
            </ul>
            <p className="mt-2">A definição final das bases legais depende de {PENDING('confirmação jurídica do vínculo de cada administrador')}.</p>
          </section>
          <section>
            <h2>5. Onde os dados ficam</h2>
            <p>No ambiente real, os dados ficam no Supabase (banco de dados PostgreSQL, autenticação e armazenamento de fotos), contratado pela Gimmy Cards. Região do projeto: {PENDING('região escolhida no Supabase; recomendada: São Paulo')}. No modo de demonstração, tudo fica apenas no navegador de quem está usando, com dados fictícios.</p>
          </section>
          <section>
            <h2>6. Quem pode acessar</h2>
            <p>Somente administradores autorizados, depois de entrar com e-mail e senha. O banco de dados recusa qualquer leitura ou alteração de quem não faz parte da equipe, mesmo que alguém tente acessar sem passar pelas telas. O marketplace só consegue ler os anúncios publicados e os campos públicos deles (nome, coleção, idioma, condição, preço anunciado, imagem de catálogo, disponibilidade e, quando a equipe escolhe, as fotos da unidade anunciada). Custos, lucros, despesas, histórico e as demais fotos das unidades ficam em áreas privadas. As fotos de cartas mostram só o produto; a equipe não deve fotografar pessoas ou documentos junto.</p>
          </section>
          <section>
            <h2>7. Compartilhamento</h2>
            <p>Não vendemos nem compartilhamos dados. Prestadores de infraestrutura tratam os dados em nome da Gimmy Cards: Supabase (banco, autenticação e arquivos) e {PENDING('provedor de hospedagem do site e de envio de e-mails, quando definidos')}. Esses serviços podem armazenar dados fora do Brasil, conforme os termos de cada um.</p>
            <p className="mt-2">Links externos: WhatsApp e Instagram (Meta) e o grupo da comunidade no WhatsApp abrem serviços de terceiros, com políticas de privacidade próprias. Imagens de cartas vêm da TCGdex, projeto independente, não afiliado à Nintendo ou à The Pokémon Company.</p>
          </section>
          <section>
            <h2>8. Por quanto tempo guardamos</h2>
            <ul>
              <li>Conta de administrador: enquanto a pessoa fizer parte da equipe. Ao remover o acesso, a conta deixa de entrar no sistema.</li>
              <li>Registros de operações financeiras e de estoque: mantidos para controle e eventuais obrigações legais. Prazo: {PENDING('prazo de retenção definido pela Gimmy Cards/contador')}.</li>
            </ul>
            <p className="mt-2">Operações confirmadas não são apagadas: correções aparecem como cancelamento ou estorno, para o histórico financeiro continuar íntegro.</p>
          </section>
          <section>
            <h2>9. Seus direitos</h2>
            <p>Como titular, você pode pedir confirmação do tratamento, acesso, correção, anonimização, portabilidade, informação sobre compartilhamento e eliminação de dados quando cabível (art. 18 da LGPD). Alguns registros de operações podem precisar ser mantidos mesmo após um pedido de exclusão, quando houver base legal para isso.</p>
          </section>
          <section>
            <h2>10. Segurança</h2>
            <ul>
              <li>Acesso à área da equipe só com login individual; não existe cadastro aberto.</li>
              <li>O marketplace não grava nada no banco de dados: visitantes só leem anúncios publicados.</li>
              <li>Regras de acesso aplicadas no banco de dados, não apenas nas telas.</li>
              <li>Operações financeiras atômicas, sem exclusão silenciosa, com registro de quem fez cada alteração.</li>
              <li>Conexões criptografadas (HTTPS) no ambiente real.</li>
            </ul>
            <p className="mt-2">Em caso de incidente de segurança que possa causar risco ou dano relevante, a Gimmy Cards avaliará a comunicação aos titulares e à ANPD, conforme o art. 48 da LGPD. Responsável por esse procedimento: {PENDING('nome do responsável')}.</p>
          </section>
          <section>
            <h2>11. Contato de privacidade</h2>
            <p>Encarregado ou contato para assuntos de dados pessoais: {PENDING('nome do encarregado ou responsável')}. E-mail: {PENDING('e-mail de privacidade; a loja usa lojagimmycards@gmail.com, confirmar se é o canal oficial')}.</p>
          </section>
          <section>
            <h2>12. Atualizações</h2>
            <p>Esta política pode mudar quando o sistema mudar. A data no topo indica a última atualização.</p>
          </section>
        </div>
      </main>
    </div>
  )
}
