/*
 * ALAVANCAGEM TRADER – SPORTFY
 * Estrutura dos dados: ver ESTRUTURA.md
 *
 * Valores em dinheiro são guardados em CENTAVOS (números inteiros),
 * para evitar erros de arredondamento. US$ 10,00 = 1000.
 *
 * Seções: 1) Configuração  2) Cálculos  3) Armazenamento
 *         4) Operações e ciclos  5) Interface
 */
(() => {
  'use strict';

  /* ========== 1) CONFIGURAÇÃO ========== */
  const CONFIG = Object.freeze({
    // Valor assumido em registros antigos sem o campo "inicial". NÃO alterar.
    RESPONSABILIDADE_INICIAL: 1000, // US$ 10,00
    // Capital de referência dos ciclos novos (o usuário pode trocar no campo da tela).
    CAPITAL_PADRAO: 2000, // US$ 20,00
    MAX_ENTRADAS: 10,
    ESTRATEGIAS: Object.freeze(['0x1', '0x2', 'Goleada', '2x2', 'Outra']),
    CHAVE: 'alavancagemTrader.sportfy',
    VERSAO: 1
  });

  /* ========== 2) CÁLCULOS ========== */

  // Stake LAY = Responsabilidade ÷ (Odd - 1), arredondada ao centavo.
  function calcularStake(responsabilidade, odd) {
    return Math.round(responsabilidade / (odd - 1));
  }

  // Lucro GREEN = Stake LAY. Sem taxa e sem comissão.
  function calcularLucro(stake) {
    return stake;
  }

  // Aceita "1,50" ou "1.50". Retorna null se o texto não for uma odd maior que 1.
  function lerOdd(texto) {
    const limpo = String(texto).trim().replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(limpo)) return null;
    const odd = Number(limpo);
    return Number.isFinite(odd) && odd > 1 ? odd : null;
  }

  // Monta os valores de uma operação, ou explica por que ela não é possível.
  function simular(responsabilidade, textoOdd) {
    const odd = lerOdd(textoOdd);
    if (odd === null) return { erro: 'Informe uma odd maior que 1.' };
    const stake = calcularStake(responsabilidade, odd);
    const lucro = calcularLucro(stake);
    if (stake < 1) return { erro: 'Odd alta demais: a stake ficaria abaixo de US$ 0,01.' };
    if (!Number.isSafeInteger(responsabilidade + lucro)) {
      return { erro: 'Valor grande demais para calcular com precisão.' };
    }
    return { odd, responsabilidade, stake, lucro };
  }

  /* ========== 3) ARMAZENAMENTO ========== */

  function novoCiclo(numero, inicial = CONFIG.CAPITAL_PADRAO, alavancagem = null) {
    return {
      numero,
      alavancagem,              // id da alavancagem; null = começa na próxima entrada
      inicial,
      iniciadoEm: new Date().toISOString(),
      encerradoEm: null,
      motivoEncerramento: null, // 'RED' ou 'LIMITE'
      responsabilidade: inicial,
      entradas: []              // base para o histórico e gráficos da etapa 2
    };
  }

  function estadoInicial() {
    return {
      versao: CONFIG.VERSAO,
      cicloAtual: novoCiclo(1),
      pendente: null,       // entrada confirmada aguardando resultado
      ciclosEncerrados: [], // ciclos completos, com todas as entradas
      alavancagens: []      // { id, nome, iniciadaEm, encerradaEm }
    };
  }

  let problemaArmazenamento = '';

  function carregarEstado() {
    let bruto = null;
    try {
      bruto = localStorage.getItem(CONFIG.CHAVE);
      if (!bruto) return estadoInicial();
      const dados = JSON.parse(bruto);
      if (dados.versao === CONFIG.VERSAO && dados.cicloAtual &&
          Array.isArray(dados.cicloAtual.entradas) && Array.isArray(dados.ciclosEncerrados)) {
        if (!Array.isArray(dados.alavancagens)) {
          // Cópia dos dados como estavam antes da migração.
          try { localStorage.setItem(CONFIG.CHAVE + '.antes-alavancagens', bruto); } catch (_) {}
          migrar(dados);
          try { localStorage.setItem(CONFIG.CHAVE, JSON.stringify(dados)); } catch (_) {}
        }
        return dados;
      }
      throw new Error('formato inválido');
    } catch (e) {
      problemaArmazenamento = 'Não foi possível ler os dados salvos.';
      // Guarda uma cópia do conteúdo ilegível antes de qualquer nova gravação.
      try { if (bruto) localStorage.setItem(CONFIG.CHAVE + '.backup', bruto); } catch (_) {}
      return estadoInicial();
    }
  }

  function salvarEstado() {
    try {
      localStorage.setItem(CONFIG.CHAVE, JSON.stringify(estado));
      problemaArmazenamento = '';
    } catch (e) {
      problemaArmazenamento = 'Atenção: o navegador não está salvando os dados.';
    }
    // Permite que a etapa 2 atualize gráficos e histórico a cada mudança.
    document.dispatchEvent(new CustomEvent('sportfy:atualizado'));
  }

  /*
   * Migração dos dados sem alavancagens: os ciclos encerrados de cada mês viram
   * uma alavancagem. Só ACRESCENTA campos; nenhum valor antigo é alterado.
   * O ciclo em andamento entra na alavancagem do mês atual.
   */
  function migrar(d) {
    const porMes = new Map();
    d.alavancagens = [];
    const criarGrupo = (mes, inicio) => {
      const a = { id: d.alavancagens.length + 1, nome: '', iniciadaEm: inicio, encerradaEm: null };
      d.alavancagens.push(a);
      porMes.set(mes, a);
      return a;
    };
    d.ciclosEncerrados.forEach((c) => {
      const mes = chaveMes(c);
      const a = porMes.get(mes) || criarGrupo(mes, c.entradas[0]?.confirmadaEm || c.iniciadoEm);
      c.alavancagem = a.id;
      a.encerradaEm = c.encerradoEm;
    });
    const atual = d.cicloAtual;
    // Quem nunca escolheu um valor passa a começar o ciclo vazio com o capital de referência.
    if (d.inicial === undefined && !atual.entradas.length && !d.pendente) {
      atual.inicial = atual.responsabilidade = CONFIG.CAPITAL_PADRAO;
    }
    const mesAtual = chaveMes({ encerradoEm: null });
    let aberta = porMes.get(mesAtual);
    if (!aberta && (atual.entradas.length || d.pendente)) aberta = criarGrupo(mesAtual,
      (atual.entradas[0] || d.pendente)?.confirmadaEm || atual.iniciadoEm);
    atual.alavancagem = aberta ? aberta.id : null;
    if (aberta) aberta.encerradaEm = null;
    return d;
  }

  let estado = carregarEstado();

  /* ----- Alavancagens ----- */
  const alavancagemAberta = () =>
    estado.alavancagens.find((a) => a.id === estado.cicloAtual.alavancagem) || null;
  const proximoId = () => 1 + Math.max(0, ...estado.alavancagens.map((a) => a.id));

  // Remove alavancagens que ficaram sem nenhuma entrada (cancelada ou apagada).
  function limparVazias() {
    const atual = estado.cicloAtual;
    const usadas = new Set(estado.ciclosEncerrados.map((c) => c.alavancagem));
    if (atual.entradas.length || estado.pendente) usadas.add(atual.alavancagem);
    estado.alavancagens = estado.alavancagens.filter((a) => usadas.has(a.id));
    if (!usadas.has(atual.alavancagem)) atual.alavancagem = null;
  }

  // Só é possível encerrar entre um ciclo e outro (o ciclo não se encerra à mão).
  function encerrarAlavancagem() {
    const a = alavancagemAberta();
    if (!a || estado.pendente || estado.cicloAtual.entradas.length) return false;
    a.encerradaEm = new Date().toISOString();
    estado.cicloAtual = novoCiclo(estado.cicloAtual.numero, estado.inicial);
    salvarEstado();
    renderizar();
    return true;
  }

  function renomearAlavancagem(id, nome) {
    const a = estado.alavancagens.find((x) => x.id === id);
    if (!a) return;
    a.nome = nome.trim().replace(/\s+/g, ' ').slice(0, 40);
    salvarEstado();
    renderizar();
  }

  /* ========== 4) OPERAÇÕES E CICLOS ========== */

  function confirmarEntrada(operacao) {
    if (estado.pendente) return false;
    if (!alavancagemAberta()) {
      const a = { id: proximoId(), nome: '', iniciadaEm: new Date().toISOString(), encerradaEm: null };
      estado.alavancagens.push(a);
      estado.cicloAtual.alavancagem = a.id;
    }
    estado.pendente = {
      numero: estado.cicloAtual.entradas.length + 1,
      tipo: 'LAY',
      estrategia,
      odd: operacao.odd,
      responsabilidade: operacao.responsabilidade,
      stake: operacao.stake,
      lucroPotencial: operacao.lucro,
      confirmadaEm: new Date().toISOString()
    };
    window.SportfyTimes?.aplicar(estado.pendente, estado);
    salvarEstado();
    return true;
  }

  // Move a entrada pendente para o ciclo, já com o resultado.
  function gravarResultado(resultado, valor) {
    const entrada = { ...estado.pendente, resultado, valor, registradaEm: new Date().toISOString() };
    estado.cicloAtual.entradas.push(entrada);
    estado.pendente = null;
    return entrada;
  }

  // Próxima responsabilidade = responsabilidade atual + lucro GREEN.
  function atualizarResponsabilidade(lucro) {
    estado.cicloAtual.responsabilidade += lucro;
  }

  function encerrarCiclo(motivo) {
    const ciclo = estado.cicloAtual;
    ciclo.encerradoEm = new Date().toISOString();
    ciclo.motivoEncerramento = motivo;
    estado.ciclosEncerrados.push(ciclo);
    // Volta ao valor inicial, dentro da mesma alavancagem.
    estado.cicloAtual = novoCiclo(ciclo.numero + 1, estado.inicial, ciclo.alavancagem);
  }

  // Encerra o ciclo quando houver RED ou quando completar 10 entradas.
  function controlarEntradas(resultado) {
    if (resultado === 'RED') {
      encerrarCiclo('RED');
      return 'RED';
    }
    if (estado.cicloAtual.entradas.length >= CONFIG.MAX_ENTRADAS) {
      encerrarCiclo('LIMITE');
      return 'LIMITE';
    }
    return null;
  }

  // Refaz as contas de uma lista de entradas a partir do valor inicial.
  // Retorna null se algum valor ficar impossível de calcular.
  function recalcular(inicial, lista) {
    let resp = inicial;
    const entradas = [];
    for (const e of lista) {
      const stake = calcularStake(resp, e.odd);
      if (stake < 1 || !Number.isSafeInteger(resp + stake)) return null;
      const lucro = calcularLucro(stake);
      const green = e.resultado === 'GREEN';
      entradas.push({ ...e, numero: entradas.length + 1, responsabilidade: resp, stake,
        lucroPotencial: lucro, valor: green ? lucro : -resp });
      if (green) resp += lucro;
    }
    return { entradas, responsabilidade: resp };
  }

  function corrigirInicial(valor) {
    const ciclo = estado.cicloAtual;
    if (estado.pendente) return false;
    const novo = recalcular(valor, ciclo.entradas);
    if (!novo) return false;
    Object.assign(ciclo, novo, { inicial: valor });
    estado.inicial = valor;
    salvarEstado();
    return true;
  }

  // Os números internos precisam continuar em sequência depois de apagar.
  function renumerar() {
    estado.ciclosEncerrados.forEach((c, i) => { c.numero = i + 1; });
    estado.cicloAtual.numero = estado.ciclosEncerrados.length + 1;
  }

  function apagarCiclo(numero) {
    if (estado.cicloAtual.numero === numero) {
      estado.pendente = null;
      estado.cicloAtual = novoCiclo(numero, estado.inicial, estado.cicloAtual.alavancagem);
    } else {
      estado.ciclosEncerrados = estado.ciclosEncerrados.filter((c) => c.numero !== numero);
      renumerar();
    }
    limparVazias();
    salvarEstado();
    renderizar();
  }

  // Retorna o texto do aviso, ou null se não foi possível apagar.
  function apagarEntrada(numeroCiclo, numeroEntrada) {
    const atual = estado.cicloAtual;
    const aberto = atual.numero === numeroCiclo;
    const ciclo = aberto ? atual : estado.ciclosEncerrados.find((c) => c.numero === numeroCiclo);
    if (!ciclo || (aberto && estado.pendente)) return null;
    const restantes = ciclo.entradas.filter((e) => e.numero !== numeroEntrada);
    const novo = recalcular(ciclo.inicial ?? CONFIG.RESPONSABILIDADE_INICIAL, restantes);
    if (!novo) return null;
    if (!aberto && !restantes.length) {
      apagarCiclo(numeroCiclo);
      return 'Ciclo apagado, pois ficou sem entradas.';
    }
    Object.assign(ciclo, novo);
    let texto = 'Entrada apagada e ciclo recalculado.';
    if (!aberto) {
      const temRed = restantes.some((e) => e.resultado === 'RED');
      // O ciclo perdeu o RED ou a 10ª entrada: volta a ficar aberto, se o seguinte estiver vazio.
      const ultimo = estado.ciclosEncerrados.at(-1) === ciclo;
      // Nunca reabre um ciclo de uma alavancagem que não seja a aberta.
      const mesma = ciclo.alavancagem === atual.alavancagem;
      if (!temRed && ultimo && mesma && !atual.entradas.length && !estado.pendente) {
        estado.ciclosEncerrados.pop();
        Object.assign(ciclo, { encerradoEm: null, motivoEncerramento: null });
        estado.cicloAtual = ciclo;
        texto = 'Entrada apagada. O ciclo voltou a ficar em andamento.';
      } else {
        ciclo.motivoEncerramento = temRed ? 'RED' : 'MANUAL';
      }
    }
    salvarEstado();
    renderizar();
    return texto;
  }

  function pedirZerar() {
    const ciclo = estado.cicloAtual;
    pedirConfirmacao('Apagar este ciclo?', [
      ['Entradas', String(ciclo.entradas.length + (estado.pendente ? 1 : 0))],
      ['Atenção', 'não dá para desfazer']
    ], () => {
      campoOdd.value = '';
      estrategia = '';
      mostrarAviso('Ciclo apagado. Escolha o valor inicial.', 'green');
      apagarCiclo(ciclo.numero);
    });
  }

  function cancelarPendente() {
    if (!estado.pendente) return;
    pedirConfirmacao('Cancelar esta entrada?', [
      ['Entrada', `${estado.pendente.numero} de ${CONFIG.MAX_ENTRADAS}`],
      ['Odd LAY', formatarOdd(estado.pendente.odd)]
    ], () => {
      estado.pendente = null;
      limparVazias();
      campoOdd.value = '';
      estrategia = '';
      mostrarAviso('Entrada cancelada.');
      salvarEstado();
      renderizar();
    });
  }

  const estrategias = () => [...CONFIG.ESTRATEGIAS, ...(estado.estrategias || [])];

  function registrarGreen() {
    if (!estado.pendente) return null;
    const entrada = gravarResultado('GREEN', estado.pendente.lucroPotencial);
    atualizarResponsabilidade(entrada.valor);
    const encerrou = controlarEntradas('GREEN');
    salvarEstado();
    return { entrada, encerrou };
  }

  function registrarRed() {
    if (!estado.pendente) return null;
    const entrada = gravarResultado('RED', -estado.pendente.responsabilidade);
    const encerrou = controlarEntradas('RED');
    salvarEstado();
    return { entrada, encerrou };
  }

  /* ----- Meses: o ciclo pertence ao mês em que foi encerrado ----- */
  function chaveMes(c) {
    const d = c.encerradoEm ? new Date(c.encerradoEm) : new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  // A numeração exibida recomeça em 1 a cada alavancagem (a interna continua única).
  const numeroNaAlavancagem = (c) => 1 + estado.ciclosEncerrados.filter(
    (x) => x.numero < c.numero && x.alavancagem === c.alavancagem).length;

  /* ========== 5) INTERFACE ========== */

  const el = (id) => document.getElementById(id);
  const campoOdd = el('odd');
  const modal = el('modal');
  let acaoConfirmada = null;
  let estrategia = ''; // escolhida para a próxima entrada
  const campoEstrategia = el('estrategia');

  function mostrarEstrategias() {
    const atual = estado.pendente ? estado.pendente.estrategia || '' : estrategia;
    campoEstrategia.replaceChildren(new Option('Selecione…', ''),
      ...estrategias().map((n) => new Option(n, n)), new Option('+ Nova estratégia…', '+'));
    // O "+" é o último item; nomes cadastrados nunca podem ser só "+".
    campoEstrategia.value = atual;
    el('bloco-nova').hidden = true;
  }

  function escolherEstrategia(nome) {
    if (estado.pendente) {
      estado.pendente.estrategia = nome;
      salvarEstado();
    } else {
      estrategia = nome;
    }
    renderizar();
  }

  function adicionarEstrategia() {
    const nome = el('nova').value.trim().replace(/\s+/g, ' ');
    if (!nome || nome === '+') return;
    let existente = estrategias().find((n) => n.toLowerCase() === nome.toLowerCase());
    if (!existente) {
      estado.estrategias = [...(estado.estrategias || []), nome];
      existente = nome;
      salvarEstado();
    }
    el('nova').value = '';
    escolherEstrategia(existente);
  }

  const moeda = (centavos) => 'US$ ' + (centavos / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });
  const formatarOdd = (odd) => odd.toLocaleString('pt-BR', {
    minimumFractionDigits: 2, maximumFractionDigits: 10
  });

  function mostrarAviso(texto, tipo = '') {
    const aviso = el('aviso');
    aviso.textContent = texto;
    aviso.className = 'aviso ' + tipo;
    aviso.hidden = !texto;
  }

  // Recalcula stake, lucro e prejuízo enquanto o usuário digita.
  function atualizarCalculos() {
    const p = estado.pendente;
    const responsabilidade = p ? p.responsabilidade : estado.cicloAtual.responsabilidade;
    const op = p
      ? { stake: p.stake, lucro: p.lucroPotencial }
      : simular(responsabilidade, campoOdd.value);
    const valido = !op.erro;

    el('stake').textContent = valido ? moeda(op.stake) : '—';
    el('lucro').textContent = valido ? '+' + moeda(op.lucro) : '—';
    el('prejuizo').textContent = '-' + moeda(responsabilidade);
    el('erro-odd').textContent = !valido && campoOdd.value.trim() ? op.erro : '';
    el('btn-confirmar').disabled = !valido || !estrategia;
  }

  function renderizar() {
    const ciclo = estado.cicloAtual;
    const p = estado.pendente;
    const aberta = alavancagemAberta();

    el('alavancagem').textContent = aberta
      ? `Alavancagem ${aberta.id}${aberta.nome ? ' · ' + aberta.nome : ''}`
      : `Alavancagem ${proximoId()} (nova)`;
    el('btn-encerrar').hidden = !aberta || Boolean(p) || ciclo.entradas.length > 0;
    el('ciclo').textContent = numeroNaAlavancagem(ciclo);
    el('entrada').textContent = `${ciclo.entradas.length + 1} de ${CONFIG.MAX_ENTRADAS}`;
    el('responsabilidade').textContent = moeda(ciclo.responsabilidade);

    campoOdd.disabled = Boolean(p);
    if (p) campoOdd.value = formatarOdd(p.odd);
    el('btn-confirmar').hidden = Boolean(p);
    // Depois que o ciclo começa, a entrada é automática (valor atual + lucro).
    el('bloco-inicial').hidden = Boolean(p) || ciclo.entradas.length > 0;
    el('area-resultado').hidden = !p;

    mostrarEstrategias();
    el('btn-corrigir').hidden = Boolean(p) || !ciclo.entradas.length;
    el('btn-zerar').hidden = !p && !ciclo.entradas.length;
    atualizarCalculos();
    if (problemaArmazenamento) mostrarAviso(problemaArmazenamento, 'red');
  }

  // Abre a janela de confirmação. A ação só acontece ao tocar em CONFIRMAR.
  function pedirConfirmacao(titulo, linhas, acao) {
    el('modal-titulo').textContent = titulo;
    const resumo = el('modal-resumo');
    resumo.textContent = '';
    linhas.forEach(([rotulo, valor]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = rotulo;
      dd.textContent = valor;
      resumo.append(dt, dd);
    });
    acaoConfirmada = acao;
    modal.showModal();
    el('modal-cancelar').focus();
  }

  function fecharModal() {
    acaoConfirmada = null;
    if (modal.open) modal.close();
  }

  function aoConfirmarEntrada(evento) {
    evento.preventDefault();
    if (estado.pendente) return;
    const op = simular(estado.cicloAtual.responsabilidade, campoOdd.value);
    if (op.erro || !estrategia) return;
    campoOdd.blur();
    const [mandante, visitante] = window.SportfyTimes?.nomesAtuais() || [];
    if (mandante && mandante === visitante) return mostrarAviso('Mandante e visitante estão iguais.', 'red');
    pedirConfirmacao('Confirmar entrada?', [
      ['Alavancagem', String(estado.cicloAtual.alavancagem || proximoId())],
      ['Ciclo', String(numeroNaAlavancagem(estado.cicloAtual))],
      ['Entrada', `${estado.cicloAtual.entradas.length + 1} de ${CONFIG.MAX_ENTRADAS}`],
      ['Operação', 'LAY'],
      ['Mandante', mandante || '—'],
      ['Visitante', visitante || '—'],
      ['Estratégia', estrategia],
      ['Odd LAY', formatarOdd(op.odd)],
      ['Responsabilidade', moeda(op.responsabilidade)],
      ['Stake LAY', moeda(op.stake)],
      ['Se GREEN', '+' + moeda(op.lucro)],
      ['Se RED', '-' + moeda(op.responsabilidade)]
    ], () => {
      confirmarEntrada(op);
      mostrarAviso('');
      renderizar();
    });
  }

  function aoEscolherResultado(resultado) {
    const p = estado.pendente;
    if (!p) return;
    const green = resultado === 'GREEN';
    const valor = green ? '+' + moeda(p.lucroPotencial) : '-' + moeda(p.responsabilidade);

    pedirConfirmacao(`Registrar ${resultado}?`, [
      ['Entrada', `${p.numero} de ${CONFIG.MAX_ENTRADAS}`],
      ['Estratégia', p.estrategia || 'Sem estratégia'],
      ['Odd LAY', formatarOdd(p.odd)],
      ['Resultado', valor]
    ], () => {
      const r = green ? registrarGreen() : registrarRed();
      if (!r) return;
      let texto = `${resultado} registrado: ${valor}.`;
      if (r.encerrou === 'RED') texto += ' Ciclo encerrado. Novo ciclo com ' + moeda(estado.cicloAtual.responsabilidade) + '.';
      if (r.encerrou === 'LIMITE') texto += ' 10 entradas completas! Novo ciclo com ' + moeda(estado.cicloAtual.responsabilidade) + '.';
      campoOdd.value = '';
      estrategia = '';
      mostrarAviso(texto, green ? 'green' : 'red');
      renderizar();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function abrirCorrecao() {
    const c = estado.cicloAtual;
    el('corrigir-valor').value = ((c.inicial ?? CONFIG.RESPONSABILIDADE_INICIAL) / 100)
      .toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    el('corrigir-erro').textContent = '';
    el('corrigir').showModal();
  }

  function salvarCorrecao() {
    let texto = el('corrigir-valor').value.trim();
    if (texto.includes(',')) texto = texto.replace(/\./g, '').replace(',', '.');
    const valor = /^\d+(\.\d+)?$/.test(texto) ? Math.round(Number(texto) * 100) : 0;
    if (!Number.isSafeInteger(valor) || valor < 1 || !corrigirInicial(valor)) {
      el('corrigir-erro').textContent = 'Valor inválido para este ciclo.';
      return;
    }
    el('corrigir').close();
    mostrarAviso('Valor inicial corrigido para ' + moeda(valor) + '.', 'green');
    renderizar();
  }

  function pedirEncerrarAlavancagem() {
    const a = alavancagemAberta();
    if (!a) return;
    const ciclos = estado.ciclosEncerrados.filter((c) => c.alavancagem === a.id);
    pedirConfirmacao(`Encerrar a alavancagem ${a.id}?`, [
      ['Ciclos', String(ciclos.length)],
      ['Histórico', 'continua salvo']
    ], () => {
      if (encerrarAlavancagem()) mostrarAviso(`Alavancagem ${a.id} encerrada.`, 'green');
    });
  }

  /* ========== EVENTOS ========== */
  el('btn-encerrar').addEventListener('click', pedirEncerrarAlavancagem);
  el('btn-corrigir').addEventListener('click', abrirCorrecao);
  el('btn-cancelar-entrada').addEventListener('click', cancelarPendente);
  el('btn-zerar').addEventListener('click', pedirZerar);
  el('corrigir-ok').addEventListener('click', salvarCorrecao);
  el('corrigir-cancelar').addEventListener('click', () => el('corrigir').close());
  el('corrigir-valor').addEventListener('input', () => { el('corrigir-erro').textContent = ''; });
  campoEstrategia.addEventListener('change', () => {
    if (campoEstrategia.value !== '+') return escolherEstrategia(campoEstrategia.value);
    el('bloco-nova').hidden = false;
    if (!estado.pendente) estrategia = '';
    atualizarCalculos();
    el('nova').focus();
  });
  el('btn-nova').addEventListener('click', adicionarEstrategia);
  el('nova').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); adicionarEstrategia(); }
  });
  campoOdd.addEventListener('input', atualizarCalculos);
  el('form-entrada').addEventListener('submit', aoConfirmarEntrada);
  el('btn-green').addEventListener('click', () => aoEscolherResultado('GREEN'));
  el('btn-red').addEventListener('click', () => aoEscolherResultado('RED'));
  el('modal-cancelar').addEventListener('click', fecharModal);
  modal.addEventListener('cancel', () => { acaoConfirmada = null; }); // Esc / voltar
  el('modal-ok').addEventListener('click', () => {
    const acao = acaoConfirmada;
    fecharModal(); // limpa a ação antes, evitando registro em dobro
    if (acao) acao();
  });

  // Mantém duas abas abertas sincronizadas.
  window.addEventListener('storage', (e) => {
    if (e.key !== CONFIG.CHAVE && e.key !== null) return;
    fecharModal();
    el('corrigir').close();
    estado = carregarEstado();
    campoOdd.value = '';
    renderizar();
  });

  /* ========== API PARA A ETAPA 2 ========== */
  window.SportfyApp = Object.freeze({
    CONFIG,
    calcularStake,
    calcularLucro,
    formatarMoeda: moeda,
    obterEstado: () => JSON.parse(JSON.stringify(estado)),
    formatarOdd,
    chaveMes,
    numeroNaAlavancagem,
    renomearAlavancagem,
    atualizar: (mudar) => { mudar(estado); salvarEstado(); renderizar(); },
    migrar,
    mostrarAviso,
    pedirConfirmacao,
    apagarCiclo,
    apagarEntrada,
    // Vale já se o ciclo ainda não começou; senão, a partir do próximo.
    definirInicial: (centavos) => {
      estado.inicial = centavos;
      const c = estado.cicloAtual;
      const agora = !estado.pendente && !c.entradas.length;
      if (agora) c.inicial = c.responsabilidade = centavos;
      salvarEstado();
      renderizar();
      return agora;
    },
    // Usado pela importação de backup (já validado em etapa2.js).
    substituirEstado: (novo) => {
      estado = novo;
      campoOdd.value = '';
      salvarEstado();
      renderizar();
    }
  });

  renderizar();
})();

/* Etapa 2: abas, gráfico, histórico, painel e backup. Os cálculos ficam em script.js. */
(() => {
  'use strict';
  const App = window.SportfyApp;
  const { CONFIG, formatarMoeda: moeda, formatarOdd } = App;
  const el = (id) => document.getElementById(id);
  const sinal = (v) => (v > 0 ? '+' : v < 0 ? '-' : '') + moeda(Math.abs(v));
  const cor = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
  const data = (iso) => iso ? new Date(iso).toLocaleString('pt-BR') : 'Em andamento';
  const total = (ciclo) => ciclo.entradas.reduce((s, e) => s + e.valor, 0);

  function criar(tag, texto = '', classe = '') {
    const n = document.createElement(tag);
    n.textContent = texto;
    n.className = classe;
    return n;
  }
  function preencher(dl, linhas) {
    dl.replaceChildren(...linhas.flatMap(([r, v, c]) => [criar('dt', r), criar('dd', v, c)]));
    return dl;
  }

  const nomeMes = (chave) => {
    const [ano, mes] = chave.split('-').map(Number);
    const t = new Date(ano, mes - 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return t[0].toUpperCase() + t.slice(1);
  };
  const soma = (ciclos) => ciclos.reduce((s, c) => s + total(c), 0);

  // Cada célula é [texto principal, texto secundário, cor] ou um texto simples.
  function tabela(titulos, linhas) {
    const t = criar('table');
    const cabeca = criar('tr');
    cabeca.append(...titulos.map((x) => criar('th', x)));
    t.append(cabeca, ...linhas.map((linha) => {
      const tr = criar('tr');
      tr.append(...linha.map((cel) => {
        const [a, b, c = ''] = [].concat(cel);
        const td = criar('td', '', c);
        td.append(criar('div', a));
        if (b) td.append(criar('div', b, 'menor'));
        return td;
      }));
      return tr;
    }));
    return t;
  }

  function botaoApagar(texto, acao) {
    const b = criar('button', texto, 'apagar');
    b.type = 'button';
    b.addEventListener('click', acao);
    return b;
  }

  /* ----- Card em imagem para compartilhar ----- */
  function desenharCard(c) {
    const LARGURA = 1080, LINHA = 108;
    const tela = document.createElement('canvas');
    tela.width = LARGURA;
    tela.height = 660 + c.entradas.length * LINHA;
    const x = tela.getContext('2d');
    const corDe = (v) => (v > 0 ? '#22c55e' : v < 0 ? '#ef4444' : '#f0f3f6');
    const escrever = (texto, px, py, tam, tinta = '#f0f3f6', alinhar = 'left', peso = 400, maximo) => {
      x.font = `${peso} ${tam}px system-ui, Roboto, sans-serif`;
      x.fillStyle = tinta;
      x.textAlign = alinhar;
      x.fillText(texto, px, py, maximo);
    };
    const linha = (py) => { x.fillStyle = '#2d333b'; x.fillRect(60, py, LARGURA - 120, 2); };
    const inicial = c.inicial ?? CONFIG.RESPONSABILIDADE_INICIAL;
    const valor = total(c);

    x.fillStyle = '#0d1117';
    x.fillRect(0, 0, tela.width, tela.height);
    escrever('ALAVANCAGEM TRADER', 540, 90, 50, '#f0f3f6', 'center', 800);
    escrever('S P O R T F Y', 540, 140, 30, '#22c55e', 'center', 700);
    escrever(`Ciclo ${App.numeroNaAlavancagem(c)} · Alavancagem ${c.alavancagem} · ${nomeMes(App.chaveMes(c))}`, 60, 230, 44, '#f0f3f6', 'left', 700, 960);
    escrever(situacao(c), 60, 280, 32, '#9da7b3');
    escrever(`Início: ${moeda(inicial)}`, 60, 345, 40, '#f0f3f6', 'left', 700);

    escrever('Entrada', 60, 420, 28, '#9da7b3');
    escrever('Entrou com', 620, 420, 28, '#9da7b3', 'right');
    escrever('Resultado', 820, 420, 28, '#9da7b3', 'right');
    escrever('Saldo', 1020, 420, 28, '#9da7b3', 'right');
    linha(440);
    c.entradas.forEach((e, i) => {
      const y = 440 + i * LINHA;
      escrever(`${e.numero}. ${e.estrategia || 'Sem estratégia'}`, 60, y + 46, 34, '#f0f3f6', 'left', 600, 370);
      escrever(`${e.tipo || 'LAY'} @ ${formatarOdd(e.odd)}`, 60, y + 86, 28, '#9da7b3', 'left', 400, 370);
      escrever(moeda(e.responsabilidade), 620, y + 46, 32, '#f0f3f6', 'right', 400, 180);
      escrever(e.resultado, 820, y + 46, 34, corDe(e.valor), 'right', 800);
      escrever(sinal(e.valor), 820, y + 86, 28, corDe(e.valor), 'right', 400, 180);
      escrever(moeda(e.responsabilidade + e.valor), 1020, y + 46, 32, '#f0f3f6', 'right', 400, 180);
      linha(y + LINHA);
    });

    const base = 440 + c.entradas.length * LINHA;
    escrever(c.encerradoEm ? 'Resultado do ciclo' : 'Resultado parcial', 540, base + 70, 32, '#9da7b3', 'center');
    escrever(sinal(valor), 540, base + 150, 76, corDe(valor), 'center', 800);
    return tela;
  }

  async function compartilhar(c) {
    const nome = `alavancagem-${c.alavancagem}-ciclo-${App.numeroNaAlavancagem(c)}-${App.chaveMes(c)}.png`;
    const blob = await new Promise((ok) => desenharCard(c).toBlob(ok, 'image/png'));
    if (!blob) return App.mostrarAviso('Não foi possível gerar a imagem.', 'red');
    const arquivo = new File([blob], nome, { type: 'image/png' });
    // No celular abre o menu de compartilhar, com o WhatsApp.
    if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
      try {
        await navigator.share({ files: [arquivo] });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return; // a pessoa fechou o menu
      }
    }
    // Sem compartilhamento direto (ex.: computador): baixa a imagem.
    const url = URL.createObjectURL(blob);
    const a = criar('a');
    a.href = url;
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    App.mostrarAviso('Imagem salva em Downloads. Anexe no WhatsApp.', 'green');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function pedirApagarEntrada(c, e) {
    App.pedirConfirmacao('Apagar esta entrada?', [
      ['Ciclo', `${App.numeroNaAlavancagem(c)} da alavancagem ${c.alavancagem}`],
      ['Entrada', `${e.numero}. ${e.resultado} ${sinal(e.valor)}`],
      ['Atenção', 'as entradas seguintes são recalculadas']
    ], () => {
      const texto = App.apagarEntrada(c.numero, e.numero);
      App.mostrarAviso(texto || 'Não foi possível apagar. Registre ou cancele a entrada pendente.', texto ? 'green' : 'red');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function pedirApagarCiclo(c) {
    App.pedirConfirmacao('Apagar o ciclo inteiro?', [
      ['Ciclo', `${App.numeroNaAlavancagem(c)} da alavancagem ${c.alavancagem}`],
      ['Entradas', String(c.entradas.length)],
      ['Atenção', 'não dá para desfazer']
    ], () => {
      App.apagarCiclo(c.numero);
      App.mostrarAviso('Ciclo apagado.', 'green');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function tabelaEntradas(c, podeApagar) {
    const linhas = c.entradas.map((e) => [
      [`${e.numero}. ${e.estrategia || 'Sem estratégia'}`, `${e.tipo || 'LAY'} @ ${formatarOdd(e.odd)}${e.mandante || e.visitante ? ` · ${e.mandante || '?'} × ${e.visitante || '?'}` : ''}`],
      moeda(e.responsabilidade),
      [e.resultado, sinal(e.valor), cor(e.valor)],
      moeda(e.responsabilidade + e.valor)
    ]);
    const t = tabela(['Entrada', 'Entrou com', 'Resultado', 'Saldo'], linhas);
    t.className = 'entradas';
    if (podeApagar) {
      c.entradas.forEach((e, i) => {
        t.rows[i + 1].cells[0].append(botaoApagar('Apagar', () => pedirApagarEntrada(c, e)));
      });
    }
    return t;
  }

  const situacao = (c) => !c.encerradoEm ? `Em andamento: ${c.entradas.length} de ${CONFIG.MAX_ENTRADAS} entradas`
    : c.motivoEncerramento === 'RED' ? 'Encerrado no RED'
    : c.motivoEncerramento === 'LIMITE' ? '10 entradas completas' : 'Encerrado';

  function abrirCiclo(c) {
    el('detalhe-titulo').textContent = `Alavancagem ${c.alavancagem} · Ciclo ${App.numeroNaAlavancagem(c)} · ${nomeMes(App.chaveMes(c))}`;
    const inicial = c.inicial ?? CONFIG.RESPONSABILIDADE_INICIAL;
    const resumo = preencher(criar('dl'), [
      ['Início', data(c.iniciadoEm)],
      ['Encerramento', data(c.encerradoEm)],
      ['Capital inicial', moeda(inicial)],
      [c.encerradoEm ? 'Saldo final' : 'Saldo atual', moeda(inicial + total(c))],
      [c.encerradoEm ? 'Resultado líquido' : 'Parcial (em risco)', sinal(total(c)), cor(total(c))],
      ['Entradas', String(c.entradas.length)]
    ]);
    el('detalhe-corpo').replaceChildren(resumo, tabelaEntradas(c));
    el('detalhe').showModal();
    el('detalhe').scrollTop = 0;
  }

  let aberto = null; // id da alavancagem aberta no histórico

  function renderizar() {
    const estado = App.obterEstado();
    const fechados = estado.ciclosEncerrados;
    const atual = estado.cicloAtual;
    const resultados = fechados.map(total);

    const filtro = el('mes');
    const escolhido = filtro.value;
    const meses = [...new Set(fechados.map(App.chaveMes))].sort().reverse();
    filtro.replaceChildren(new Option('Todos os meses', ''), ...meses.map((m) => new Option(nomeMes(m), m)));
    filtro.value = meses.includes(escolhido) ? escolhido : '';
    const visiveis = fechados.filter((c) => !filtro.value || App.chaveMes(c) === filtro.value);
    el('acumulado').textContent = sinal(soma(visiveis));
    el('acumulado').className = 'total ' + cor(soma(visiveis));

    const maior = Math.max(1, ...resultados.map(Math.abs));
    el('grafico').replaceChildren(...visiveis.map((c) => {
      const v = total(c);
      const b = criar('button', '', 'coluna');
      b.type = 'button';
      const cima = criar('span'), baixo = criar('span');
      const barra = criar('i');
      barra.style.height = Math.max(4, Math.abs(v) / maior * 80) + 'px';
      if (v > 0) cima.append(criar('b', sinal(v), 'pos'), barra);
      else baixo.append(barra, criar('b', sinal(v), 'neg'));
      b.append(cima, baixo, criar('div', `A${c.alavancagem} · C${App.numeroNaAlavancagem(c)}`), criar('div', filtro.value ? '' : App.chaveMes(c).split('-').reverse().join('/'), 'rotulo'));
      b.addEventListener('click', () => abrirCiclo(c));
      return b;
    }));
    if (!fechados.length) el('grafico').append(criar('p', 'O gráfico aparece quando o primeiro ciclo for encerrado.', 'rotulo'));

    renderizarHistorico(fechados, atual, estado.alavancagens);
  }

  const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR');
  const tituloAlavancagem = (a) => `Alavancagem ${a.id}${a.nome ? ' · ' + a.nome : ''}`;

  // Capital e saldo vêm dos ciclos; nada é gravado em duplicidade.
  function numeros(a, ciclos) {
    const primeiro = ciclos[0], ultimo = ciclos.at(-1);
    const inicialDe = (c) => c.inicial ?? CONFIG.RESPONSABILIDADE_INICIAL;
    return {
      inicial: inicialDe(primeiro),
      saldo: a.encerradaEm ? inicialDe(ultimo) + total(ultimo)
        : App.obterEstado().cicloAtual.responsabilidade,
      aplicado: ciclos.reduce((s, c) => s + inicialDe(c), 0),
      resultado: soma(ciclos.filter((c) => c.encerradoEm))
    };
  }

  function cartaoAlavancagem(a, ciclos, noPeriodo) {
    const caixa = criar('section', '', 'cartao alavancagem');
    const topo = criar('div', '', 'item');
    const info = criar('div');
    info.append(criar('strong', tituloAlavancagem(a)), criar('span',
      `${a.encerradaEm ? 'Encerrada' : 'Aberta'} · início ${dia(a.iniciadaEm)}`, 'rotulo'));
    const valor = soma(noPeriodo.filter((c) => c.encerradoEm));
    topo.append(info, criar('strong', sinal(valor), cor(valor)));
    const n = numeros(a, ciclos);
    const resumo = preencher(criar('dl', '', 'painel'), [
      ['Capital inicial', moeda(n.inicial)],
      [a.encerradaEm ? 'Saldo final' : 'Saldo atual', moeda(n.saldo)]
    ]);
    const linhas = noPeriodo.map((c) => [
      [`Ciclo ${App.numeroNaAlavancagem(c)}`, situacao(c)],
      String(c.entradas.length),
      [sinal(total(c)), c.encerradoEm ? '' : 'parcial', cor(total(c))]
    ]);
    const abrir = criar('button', 'ABRIR ALAVANCAGEM', 'botao secundario');
    abrir.type = 'button';
    abrir.addEventListener('click', () => { aberto = a.id; renderizar(); window.scrollTo(0, 0); });
    caixa.append(topo, resumo, tabela(['Ciclo', 'Entradas', 'Resultado'], linhas), abrir);
    return caixa;
  }

  function detalheAlavancagem(a, ciclos, item) {
    const voltar = criar('button', '← VOLTAR AO MÊS', 'botao secundario voltar');
    voltar.type = 'button';
    voltar.addEventListener('click', () => { aberto = null; renderizar(); window.scrollTo(0, 0); });

    const caixa = criar('section', '', 'cartao');
    const n = numeros(a, ciclos);
    const entradas = ciclos.flatMap((c) => c.entradas);
    const greens = entradas.filter((e) => e.resultado === 'GREEN').length;
    const resumo = preencher(criar('dl', '', 'painel'), [
      ['Situação', a.encerradaEm ? 'Encerrada' : 'Aberta'],
      ['Data de início', data(a.iniciadaEm)],
      ...(a.encerradaEm ? [['Encerramento', data(a.encerradaEm)]] : []),
      ['Capital inicial', moeda(n.inicial)],
      [a.encerradaEm ? 'Saldo final' : 'Saldo atual', moeda(n.saldo)],
      ['Ciclos', String(ciclos.length)],
      ['Capital somado dos ciclos', moeda(n.aplicado)],
      ['Entradas', String(entradas.length)],
      ['GREEN / RED', `${greens} / ${entradas.length - greens}`],
      ['Resultado (ciclos encerrados)', sinal(n.resultado), cor(n.resultado)]
    ]);
    const renomear = criar('div', '', 'nova renomear');
    const campo = criar('input');
    campo.type = 'text';
    campo.maxLength = 40;
    campo.value = a.nome;
    campo.placeholder = 'Nome (opcional)';
    campo.setAttribute('aria-label', 'Nome da alavancagem');
    const salvar = criar('button', 'SALVAR NOME', 'botao secundario');
    salvar.type = 'button';
    salvar.addEventListener('click', () => App.renomearAlavancagem(a.id, campo.value));
    renomear.append(campo, salvar);
    caixa.append(criar('h2', tituloAlavancagem(a), 'subtitulo'), resumo, renomear);
    return [voltar, caixa, ...ciclos.map(item)];
  }

  function renderizarHistorico(fechados, atual, alavancagens) {
    const mesAtual = App.chaveMes({ encerradoEm: null });
    const todos = atual.entradas.length ? [...fechados, atual] : fechados;
    const filtro = el('hmes');
    const escolhido = filtro.value || mesAtual;
    const meses = [...new Set([mesAtual, ...todos.map(App.chaveMes)])].sort().reverse();
    filtro.replaceChildren(...meses.map((m) => new Option(nomeMes(m), m)), new Option('Todos os meses', 'todos'));
    filtro.value = [...meses, 'todos'].includes(escolhido) ? escolhido : mesAtual;
    const doMes = (c) => filtro.value === 'todos' || App.chaveMes(c) === filtro.value;

    const ciclos = fechados.filter(doMes);
    const resultados = ciclos.map(total);
    const positivos = resultados.filter((v) => v > 0);
    const negativos = resultados.filter((v) => v < 0);
    const lucro = positivos.reduce((a, b) => a + b, 0);
    const prejuizo = negativos.reduce((a, b) => a + b, 0);
    const liquido = lucro + prejuizo;
    const entradas = ciclos.flatMap((c) => c.entradas);
    const todasEntradas = todos.filter(doMes).flatMap((c) => c.entradas);
    const greens = (lista) => lista.filter((e) => e.resultado === 'GREEN').length;

    el('h-liquido').textContent = sinal(liquido);
    el('h-liquido').className = 'total ' + cor(liquido);
    const comEntradas = new Set(todos.filter(doMes).map((c) => c.alavancagem));
    preencher(el('painel'), [
      ['Alavancagens realizadas', String(comEntradas.size)],
      ['Ciclos realizados', String(ciclos.length)],
      ['Ciclos positivos', String(positivos.length), 'pos'],
      ['Ciclos negativos', String(negativos.length), 'neg'],
      ['Total de lucro', sinal(lucro), cor(lucro)],
      ['Total de prejuízo', sinal(prejuizo), cor(prejuizo)],
      ['Entradas', String(todasEntradas.length)],
      ['GREEN', String(greens(todasEntradas)), 'pos'],
      ['RED', String(todasEntradas.length - greens(todasEntradas)), 'neg'],
      ['Percentual de GREEN', todasEntradas.length ? (greens(todasEntradas) / todasEntradas.length * 100).toFixed(1).replace('.', ',') + '%' : '—']
    ]);

    const grupos = new Map();
    entradas.forEach((e) => {
      const nome = e.estrategia || 'Sem estratégia';
      if (!grupos.has(nome)) grupos.set(nome, []);
      grupos.get(nome).push(e);
    });
    const linhas = [...grupos]
      .map(([nome, lista]) => ({ nome, lista, valor: lista.reduce((s, e) => s + e.valor, 0) }))
      .sort((a, b) => b.valor - a.valor)
      .map(({ nome, lista, valor }) => [
        nome,
        `${greens(lista)} / ${lista.length - greens(lista)}`,
        [sinal(valor), '', cor(valor)]
      ]);
    el('por-estrategia').replaceChildren(linhas.length
      ? tabela(['Estratégia', 'G / R', 'Resultado'], linhas)
      : criar('p', 'Nenhum ciclo encerrado neste período.', 'rotulo'));

    const item = (c) => {
      const caixa = criar('section', '', 'cartao ciclo');
      const topo = criar('div', '', 'item');
      const info = criar('div');
      info.append(criar('strong', `Ciclo ${App.numeroNaAlavancagem(c)}`), criar('span', situacao(c), 'rotulo'));
      topo.append(info, criar('strong', (c.encerradoEm ? '' : 'Parcial ') + sinal(total(c)), cor(total(c))));
      const inicial = c.inicial ?? CONFIG.RESPONSABILIDADE_INICIAL;
      const enviar = criar('button', 'COMPARTILHAR NO WHATSAPP', 'botao compartilhar');
      enviar.type = 'button';
      enviar.addEventListener('click', () => compartilhar(c));
      caixa.append(topo, criar('p', `Início: ${moeda(inicial)}`), tabelaEntradas(c, true), enviar,
        botaoApagar('Apagar ciclo inteiro', () => pedirApagarCiclo(c)));
      // Os botões de apagar ficam escondidos até tocar em Editar.
      const editar = criar('button', 'Editar', 'corrigir editar');
      editar.type = 'button';
      editar.addEventListener('click', () => {
        editar.textContent = caixa.classList.toggle('editando') ? 'Concluir' : 'Editar';
      });
      caixa.append(editar);
      return caixa;
    };
    const daAlavancagem = (id) => todos.filter((c) => c.alavancagem === id);
    const escolhida = alavancagens.find((x) => x.id === aberto);
    el('resumo-mes').hidden = Boolean(escolhida && daAlavancagem(aberto).length);
    if (escolhida && daAlavancagem(aberto).length) {
      el('lista').replaceChildren(...detalheAlavancagem(escolhida, daAlavancagem(aberto), item));
      return;
    }
    aberto = null;

    const visiveis = todos.filter(doMes);
    const chaves = [...new Set(visiveis.map(App.chaveMes))].sort().reverse();
    el('lista').replaceChildren(...chaves.flatMap((m) => {
      const grupo = visiveis.filter((c) => App.chaveMes(c) === m);
      const valor = soma(grupo.filter((c) => c.encerradoEm));
      const titulo = criar('div', '', 'mes');
      titulo.append(criar('h2', nomeMes(m)), criar('strong', `Total do mês: ${sinal(valor)}`, cor(valor)));
      const cartoes = alavancagens
        .filter((x) => grupo.some((c) => c.alavancagem === x.id))
        .reverse()
        .map((x) => cartaoAlavancagem(x, daAlavancagem(x.id), grupo.filter((c) => c.alavancagem === x.id)));
      return [titulo, ...cartoes];
    }));
    if (!visiveis.length) el('lista').append(criar('p', 'Nenhuma operação neste período.', 'cartao rotulo'));
  }

  /* ----- Validação do backup: refaz as contas de cada entrada ----- */
  const ehData = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));

  function operacaoValida(e, numero, resp) {
    return e && e.numero === numero &&
      ['mandante', 'visitante', 'campeonato'].every((k) => e[k] === undefined || typeof e[k] === 'string') && Number.isFinite(e.odd) && e.odd > 1 &&
      e.responsabilidade === resp && Number.isSafeInteger(e.stake) && e.stake > 0 &&
      e.stake === App.calcularStake(resp, e.odd) && e.lucroPotencial === App.calcularLucro(e.stake);
  }

  function cicloValido(c, numero, encerrado) {
    if (!c || c.numero !== numero || !ehData(c.iniciadoEm) || !Array.isArray(c.entradas)) return false;
    let resp = c.inicial ?? CONFIG.RESPONSABILIDADE_INICIAL;
    if (!Number.isSafeInteger(resp) || resp < 1) return false;
    const n = c.entradas.length;
    const ok = c.entradas.every((e, i) => {
      if (!operacaoValida(e, i + 1, resp) || !ehData(e.registradaEm)) return false;
      if (e.resultado === 'GREEN') { resp += e.lucroPotencial; return e.valor === e.lucroPotencial; }
      return e.resultado === 'RED' && i === n - 1 && encerrado && e.valor === -e.responsabilidade;
    });
    if (!ok || c.responsabilidade !== resp) return false;
    const red = n > 0 && c.entradas[n - 1].resultado === 'RED';
    if (!encerrado) return c.encerradoEm === null && n < CONFIG.MAX_ENTRADAS;
    return ehData(c.encerradoEm) && n <= CONFIG.MAX_ENTRADAS &&
      (red ? c.motivoEncerramento === 'RED'
        : (n === CONFIG.MAX_ENTRADAS && c.motivoEncerramento === 'LIMITE') ||
          (n > 0 && c.motivoEncerramento === 'MANUAL'));
  }

  // Backups antigos não têm "alavancagens" e são migrados depois de validados.
  function alavancagensValidas(d) {
    if (d.alavancagens === undefined) return true;
    if (!Array.isArray(d.alavancagens)) return false;
    const ids = new Set();
    const listaOk = d.alavancagens.every((a) => a && Number.isSafeInteger(a.id) && a.id > 0 &&
      !ids.has(a.id) && ids.add(a.id) && typeof a.nome === 'string' && ehData(a.iniciadaEm) &&
      (a.encerradaEm === null || ehData(a.encerradaEm)));
    const atual = d.cicloAtual.alavancagem;
    const temEntrada = d.cicloAtual.entradas.length > 0 || d.pendente !== null;
    return listaOk && d.ciclosEncerrados.every((c) => ids.has(c.alavancagem)) &&
      (atual === null ? !temEntrada
        : d.alavancagens.some((a) => a.id === atual && a.encerradaEm === null));
  }

  function estadoValido(d) {
    if (!d || d.versao !== CONFIG.VERSAO || !Array.isArray(d.ciclosEncerrados)) return false;
    if (d.estrategias !== undefined &&
        !(Array.isArray(d.estrategias) && d.estrategias.every((n) => typeof n === 'string'))) return false;
    if (d.times !== undefined && !(Array.isArray(d.times?.extras) && d.times.extras.every((t) => t &&
        typeof t.n === 'string' && typeof t.l === 'string' && ['string', 'undefined'].includes(typeof t.de)))) return false;
    if (d.inicial !== undefined && !(Number.isSafeInteger(d.inicial) && d.inicial > 0)) return false;
    if (!d.ciclosEncerrados.every((c, i) => cicloValido(c, i + 1, true))) return false;
    if (!cicloValido(d.cicloAtual, d.ciclosEncerrados.length + 1, false)) return false;
    if (d.pendente !== null &&
        !operacaoValida(d.pendente, d.cicloAtual.entradas.length + 1, d.cicloAtual.responsabilidade)) return false;
    return alavancagensValidas(d);
  }

  el('mes').addEventListener('change', renderizar);
  el('hmes').addEventListener('change', () => { aberto = null; renderizar(); });
  el('btn-exportar').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(App.obterEstado(), null, 2)], { type: 'application/json' }));
    const a = criar('a');
    a.href = url;
    a.download = `backup-sportfy-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  el('btn-importar').addEventListener('click', () => el('arquivo').click());
  el('arquivo').addEventListener('change', async () => {
    const arquivo = el('arquivo').files[0];
    el('arquivo').value = '';
    if (!arquivo) return;
    let dados;
    try { dados = JSON.parse(await arquivo.text()); } catch (_) {}
    if (!estadoValido(dados)) {
      App.mostrarAviso('Arquivo de backup inválido. Nada foi alterado.', 'red');
      window.scrollTo(0, 0);
      return;
    }
    App.pedirConfirmacao('Substituir os dados atuais?', [
      ['Ciclos no backup', String(dados.ciclosEncerrados.length)],
      ['Ciclos atuais', String(App.obterEstado().ciclosEncerrados.length)],
      ['Atenção', 'os dados atuais serão apagados']
    ], () => {
      App.substituirEstado(Array.isArray(dados.alavancagens) ? dados : App.migrar(dados));
      aberto = null;
      renderizar();
      App.mostrarAviso('Backup importado.', 'green');
    });
  });

  const abas = document.querySelectorAll('[data-aba]');
  abas.forEach((botao) => botao.addEventListener('click', () => {
    abas.forEach((b) => {
      el('aba-' + b.dataset.aba).hidden = b !== botao;
      b.toggleAttribute('aria-current', b === botao);
    });
  }));
  el('detalhe-fechar').addEventListener('click', () => el('detalhe').close());
  document.addEventListener('sportfy:atualizado', renderizar);
  window.addEventListener('storage', renderizar);
  renderizar();
})();

// Instalação e uso offline.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

/* Valor inicial editável e conversão para reais (apenas exibição). */
(() => {
  'use strict';
  const App = window.SportfyApp;
  const el = (id) => document.getElementById(id);
  const CHAVE = 'alavancagemTrader.sportfy.cotacao';
  const ler = (t) => {
    let s = t.trim();
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(s) ? Number(s) : 0;
  };
  const br = (v, casas = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: casas });
  let cotacao = null;
  try { cotacao = JSON.parse(localStorage.getItem(CHAVE)); } catch (_) {}

  const reais = (centavos) => cotacao ? ` (R$ ${br(centavos / 100 * cotacao.valor)})` : '';

  // Coloca o valor em reais depois de cada "US$ x" que aparecer na tela.
  function decorar(raiz) {
    const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    const nos = [];
    while (andar.nextNode()) nos.push(andar.currentNode);
    nos.forEach((no) => {
      while (no && !(no.nextSibling && no.nextSibling.className === 'brl')) {
        const m = /US\$\s([\d.]+,\d{2})/.exec(no.data);
        if (!m) return;
        const resto = no.splitText(m.index + m[0].length);
        const s = document.createElement('small');
        s.className = 'brl';
        s.dataset.c = Math.round(ler(m[1]) * 100);
        s.textContent = reais(Number(s.dataset.c));
        no.parentNode.insertBefore(s, resto);
        no = resto;
      }
    });
  }
  new MutationObserver(() => decorar(document.body)).observe(document.body, { childList: true, subtree: true, characterData: true });

  function mostrarCotacao() {
    el('cotacao').value = cotacao ? br(cotacao.valor, 4) : '';
    el('cotacao-info').textContent = cotacao
      ? `${cotacao.origem} em ${new Date(cotacao.em).toLocaleString('pt-BR')}`
      : 'Sem cotação. Digite o valor do dólar.';
    document.querySelectorAll('.brl').forEach((s) => { s.textContent = reais(Number(s.dataset.c)); });
  }
  function guardar(valor, origem) {
    cotacao = { valor, origem, em: Date.now() };
    try { localStorage.setItem(CHAVE, JSON.stringify(cotacao)); } catch (_) {}
    mostrarCotacao();
  }
  async function buscar() {
    const fontes = [
      ['https://economia.awesomeapi.com.br/json/last/USD-BRL', (d) => Number(d.USDBRL.bid)],
      ['https://open.er-api.com/v6/latest/USD', (d) => Number(d.rates.BRL)]
    ];
    for (const [url, extrair] of fontes) {
      try {
        const valor = extrair(await (await fetch(url)).json());
        if (valor > 0) return guardar(valor, 'Cotação automática');
      } catch (_) {}
    }
    el('cotacao-info').textContent = 'Não consegui buscar a cotação. ' + (cotacao ? 'Usando a última salva.' : 'Digite o valor do dólar.');
  }
  el('cotacao').addEventListener('change', () => {
    const v = ler(el('cotacao').value);
    if (v > 0) guardar(v, 'Cotação manual'); else mostrarCotacao();
  });
  el('btn-cotacao').addEventListener('click', buscar);

  const mostrarInicial = () => {
    const e = App.obterEstado();
    el('inicial').value = br((e.inicial ?? App.CONFIG.CAPITAL_PADRAO) / 100);
  };
  el('inicial').addEventListener('change', () => {
    const c = Math.round(ler(el('inicial').value) * 100);
    if (!Number.isSafeInteger(c) || c < 1) {
      App.mostrarAviso('Informe um valor inicial maior que zero.', 'red');
      mostrarInicial();
      return;
    }
    App.mostrarAviso('');
    App.definirInicial(c);
  });
  document.addEventListener('sportfy:atualizado', mostrarInicial);
  window.addEventListener('storage', mostrarInicial);

  mostrarInicial();
  mostrarCotacao();
  decorar(document.body);
  if (!cotacao || cotacao.origem !== 'Cotação manual') buscar();
})();
