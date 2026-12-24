/*
 * ALAVANCAGEM TRADER – SPORTFY (Etapa 1)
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
    RESPONSABILIDADE_INICIAL: 1000, // US$ 10,00
    MAX_ENTRADAS: 10,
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

  function novoCiclo(numero) {
    return {
      numero,
      iniciadoEm: new Date().toISOString(),
      encerradoEm: null,
      motivoEncerramento: null, // 'RED' ou 'LIMITE'
      responsabilidade: CONFIG.RESPONSABILIDADE_INICIAL,
      entradas: []              // base para o histórico e gráficos da etapa 2
    };
  }

  function estadoInicial() {
    return {
      versao: CONFIG.VERSAO,
      cicloAtual: novoCiclo(1),
      pendente: null,       // entrada confirmada aguardando resultado
      ciclosEncerrados: []  // ciclos completos, com todas as entradas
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

  let estado = carregarEstado();

  /* ========== 4) OPERAÇÕES E CICLOS ========== */

  function confirmarEntrada(operacao) {
    if (estado.pendente) return false;
    estado.pendente = {
      numero: estado.cicloAtual.entradas.length + 1,
      odd: operacao.odd,
      responsabilidade: operacao.responsabilidade,
      stake: operacao.stake,
      lucroPotencial: operacao.lucro,
      confirmadaEm: new Date().toISOString()
    };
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
    estado.cicloAtual = novoCiclo(ciclo.numero + 1); // volta a US$ 10,00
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

  /* ========== 5) INTERFACE ========== */

  const el = (id) => document.getElementById(id);
  const campoOdd = el('odd');
  const modal = el('modal');
  let acaoConfirmada = null;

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
    el('btn-confirmar').disabled = !valido;
  }

  function renderizar() {
    const ciclo = estado.cicloAtual;
    const p = estado.pendente;

    el('ciclo').textContent = ciclo.numero;
    el('entrada').textContent = `${ciclo.entradas.length + 1} de ${CONFIG.MAX_ENTRADAS}`;
    el('responsabilidade').textContent = moeda(ciclo.responsabilidade);

    campoOdd.disabled = Boolean(p);
    if (p) campoOdd.value = formatarOdd(p.odd);
    el('btn-confirmar').hidden = Boolean(p);
    el('area-resultado').hidden = !p;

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
    if (op.erro) return;
    campoOdd.blur();
    pedirConfirmacao('Confirmar entrada?', [
      ['Ciclo', String(estado.cicloAtual.numero)],
      ['Entrada', `${estado.cicloAtual.entradas.length + 1} de ${CONFIG.MAX_ENTRADAS}`],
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
      ['Odd LAY', formatarOdd(p.odd)],
      ['Resultado', valor]
    ], () => {
      const r = green ? registrarGreen() : registrarRed();
      if (!r) return;
      let texto = `${resultado} registrado: ${valor}.`;
      if (r.encerrou === 'RED') texto += ' Ciclo encerrado. Novo ciclo com US$ 10,00.';
      if (r.encerrou === 'LIMITE') texto += ' 10 entradas completas! Novo ciclo com US$ 10,00.';
      campoOdd.value = '';
      mostrarAviso(texto, green ? 'green' : 'red');
      renderizar();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ========== EVENTOS ========== */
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
    mostrarAviso,
    pedirConfirmacao,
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
