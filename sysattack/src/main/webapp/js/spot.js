/* SysAttack — Projetos Spot: horas, demandas, ações e relatórios gerados com IA. */
const Spot = (() => {
  const { esc, fmt, todayIso, ic } = SA;
  // projetos encerrados: só administrador altera, e toda alteração exige justificativa (vai no cabeçalho e fica no histórico)
  const closedIds = new Set();
  let lastWhy = null; // justificativa informada há pouco (o envio da imagem logo após salvar reaproveita)
  async function logoSender(sid) {
    const extra = {};
    if (closedIds.has(sid)) {
      let why = lastWhy && lastWhy.sid === sid && Date.now() - lastWhy.t < 180000 ? lastWhy.why : await askJustification('Alterar projeto encerrado');
      if (!why) throw new Error('Alteração cancelada.');
      extra['X-Justification'] = encodeURIComponent(why);
    }
    return (m, blob) => Logo.send(m, `spot/${sid}/logo`, blob, extra);
  }
  // vigência do contrato (início até data final): todas as telas do projeto olham para ela
  const vigRange = p => ({ s: p.start_date, e: p.end_date || '' });
  const clampDate = (iso, p) => (iso < p.start_date ? p.start_date : p.end_date && iso > p.end_date ? p.end_date : iso);
  const vigText = p => p.end_date ? `${fmt(p.start_date)} a ${fmt(p.end_date)}` : `${fmt(p.start_date)} em diante`;
  const vigLine = () => `<p class="hint" style="margin:0 0 16px"><b>Vigência do contrato:</b> ${vigText(st.data)}</p>`;
  const closedScope = () => !!(st.data && st.data.closed_scope);
  const isAdmin = () => A().me && A().me.role === 'ADMIN';
  const locked = () => !!(st.data && st.data.status === 'ENCERRADO' && !isAdmin());
  function askJustification(title) {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'just';
      d.innerHTML = `<form method="dialog" class="fgrid" style="padding:24px 32px;min-width:min(520px,90vw)"><h2 style="margin:0;font-size:22px;font-weight:300;color:var(--orange)" class="full">${esc(title)}</h2>
        <p class="hint full">Este projeto está encerrado. Informe o motivo da alteração (mínimo de 10 caracteres); ele fica registrado no histórico.</p>
        <div class="field full"><label for="jt">Justificativa</label><textarea id="jt" maxlength="1000" required></textarea></div>
        <div class="form-error full" hidden role="alert"></div>
        <div class="form-actions full"><button type="button" class="btn" data-c="1">Cancelar</button><button type="submit" class="btn btn-primary">Confirmar alteração</button></div></form>`;
      document.body.appendChild(d);
      const ta = d.querySelector('textarea'), err = d.querySelector('.form-error');
      const done = v => { d.close(); d.remove(); resolve(v); };
      d.querySelector('[data-c]').addEventListener('click', () => done(null));
      d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
      d.querySelector('form').addEventListener('submit', e => {
        e.preventDefault();
        if (ta.value.trim().length < 10) { err.textContent = 'Descreva o motivo com pelo menos 10 caracteres.'; err.hidden = false; return; }
        done(ta.value.trim());
      });
      d.showModal();
      ta.focus();
    });
  }
  /** Id do projeto spot que a chamada altera (para saber se está encerrado). */
  function spotOf(url) {
    const m = /^spot\/(\d+)/.exec(url);
    if (m) return Number(m[1]);
    return /^spot\/(hours|demands|actions|reports|files|invoices|requests|rfiles|features|ffiles)\//.test(url) ? st.id : null;
  }
  async function api(method, url, body) {
    if (method !== 'GET' && !/\/send$/.test(url)) {
      const sid = spotOf(url);
      if (sid != null && closedIds.has(sid)) {
        const why = await askJustification('Alterar projeto encerrado');
        if (!why) throw new Error('Alteração cancelada.');
        lastWhy = { sid, why, t: Date.now() };
        return SA.api(method, url, body, { 'X-Justification': encodeURIComponent(why) });
      }
    }
    return SA.api(method, url, body);
  }
  const A = () => window.App;
  const D_STATUS = { EM_ANALISE: ['Em análise', 'b-grey'], APROVADO: ['Aprovado', 'b-dark'], EM_ANDAMENTO: ['Em andamento', 'b-orange'], EM_HOMOLOGACAO: ['Em homologação', 'b-orange'], EM_ESPERA: ['Em espera', 'b-grey'], CONCLUIDA: ['Concluída', 'b-green'], CANCELADA: ['Cancelada', 'b-red'] };
  const A_STATUS = { PENDENTE: ['Pendente', 'b-red'], A_CONFIRMAR: ['A confirmar', 'b-orange'], PARCIAL: ['Parcial', 'b-orange'], CONCLUIDO: ['Concluído', 'b-green'] };
  const S_STATUS = { ATIVO: ['Ativo', 'b-green'], PAUSADO: ['Pausado', 'b-orange'], ENCERRADO: ['Encerrado', 'b-grey'] };
  const MODEL = { MENSAL: 'Franquia mensal', PACOTE: 'Pacote de horas' };
  const R_STATUS = { TRIAGEM: ['Triagem', 'b-grey'], EM_ESTIMATIVA: ['Em estimativa', 'b-orange'], ESTIMADO: ['Estimado', 'b-dark'], EM_DESENVOLVIMENTO: ['Em desenvolvimento', 'b-orange'], EM_HOMOLOGACAO: ['Em homologação', 'b-dark'], ENTREGUE: ['Entregue', 'b-green'], RECUSADA: ['Recusada', 'b-red'] };
  const R_CHANNEL = { TIFLUX: 'TIFlux', EMAIL: 'E-mail' };
  const P_KIND = { PADRAO: 'Spot padrão', EVOL_SF: 'Evolutivas Salesforce', EVOL_PT: 'Evolutivas Protheus' };
  /** Nome do time externo que estima, conforme o tipo do projeto evolutivo. */
  const extName = k => k === 'EVOL_PT' ? 'Fornecedor Protheus' : 'Beecloud';
  const isEvo = p => !!p && !!p.kind && p.kind !== 'PADRAO';
  const evoMode = () => isEvo(st.data);
  /** Link do chamado: troca {n} no endereço-base pelo número; sem {n}, o número vai ao final. */
  const ticketHref = (p, no) => !p || !p.ticket_url || !no ? '' : (/\{n\}/.test(p.ticket_url) ? p.ticket_url.replace(/\{n\}/g, encodeURIComponent(no)) : p.ticket_url.replace(/\/?$/, '/') + encodeURIComponent(no));
  const ticketCell = (p, r) => { const hr = ticketHref(p, r.ticket_no); return r.ticket_no ? (hr ? `<a href="${esc(hr)}" target="_blank" rel="noopener" class="strong">#${esc(r.ticket_no)}</a>` : `<b>#${esc(r.ticket_no)}</b>`) : '<span class="small">sem nº</span>'; };
  const fmtNo = n => 'FT-' + String(n).padStart(3, '0');
  const KIND = { ACAO: 'Ação do último comitê', PENDENCIA: 'Pendência' };

  let st = { id: null, tab: 'resumo', from: null, to: null, data: null, hours: [], demands: [], actions: [], reports: [] };

  const h = n => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'h';
  const badge = (map, k) => map[k] ? `<span class="badge ${map[k][1]}">${map[k][0]}</span>` : esc(k);
  const opts = (map, sel) => Object.entries(map).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${Array.isArray(v) ? v[0] : v}</option>`).join('');
  const empty = (t, s) => `<div class="empty"><strong>${t}</strong>${s}</div>`;
  const iconBtns = (kind, id) => locked() ? '<td></td>' : `<td class="acts"><button class="icon-btn" title="Editar" aria-label="Editar" data-action="sp-edit-${kind}" data-id="${id}">${ic('edit')}</button>
    <button class="icon-btn del" title="Excluir" aria-label="Excluir" data-action="sp-del-${kind}" data-id="${id}">${ic('trash')}</button></td>`;

  // ---- semáforo de horas (ritmo semanal x franquia)
  const H_CLASS = { VERMELHO: 'h-red', AMARELO: 'h-amber', VERDE: 'h-green', NAO_INICIADO: 'h-grey', SEM_DADOS: 'h-grey', CONCLUIDO: 'h-done', CONCLUIDO_ESTOURO: 'h-red', CONCLUIDO_PEND: 'h-amber' };
  const LVL_WORD = { VERDE: 'saudável', AMARELO: 'atenção', VERMELHO: 'crítico', NA: 'poucos dados' };
  const healthTip = hl => {
    if (hl.kind === 'ESCOPO') {
      if (hl.level === 'CONCLUIDO' || hl.level === 'CONCLUIDO_PEND') return ['Projeto de escopo fechado: a saúde mostra o resultado das entregas.', ...(hl.reasons || [])];
      if (hl.level === 'NAO_INICIADO') return ['A vigência do projeto ainda não começou.'];
      return ['Compara as demandas entregues (com apontamento) com o prazo decorrido da vigência (dias úteis). A cor é a PIOR entre duas verificações:',
        ...(hl.dims || []).map(d => `• ${d.label} (${LVL_WORD[d.level] || d.level}): ${d.detail}`),
        '# Como cada verificação é avaliada',
        '• Entrega x prazo: % de prazo decorrido menos % de demandas entregues. Atenção acima de 10 pontos, atrasado acima de 25.',
        '• Prazo final: atrasado se a data final passou com demandas sem entrega; atenção nos últimos 5 dias úteis com menos de 90% entregue.'];
    }
    if (hl.level === 'CONCLUIDO' || hl.level === 'CONCLUIDO_ESTOURO') return ['Projeto encerrado: a saúde mostra o resultado final.', ...(hl.reasons || [])];
    if (hl.level === 'NAO_INICIADO') return ['O período do contrato ainda não começou.'];
    return ['A franquia é dividida pelas semanas úteis do período (segunda a sexta) e comparada com o consumo. A cor é a PIOR entre três verificações:',
      ...(hl.dims || []).map(d => `• ${d.label} (${LVL_WORD[d.level] || d.level}): ${d.detail}`),
      '# Como cada verificação é avaliada',
      '• Ritmo semanal: consumido ÷ esperado até hoje. Atenção acima de 105%, crítico acima de 120%.',
      '• Projeção no fim: ritmo médio mantido até o fim do período. Atenção acima de 90% da franquia, crítico acima de 100% (vai estourar).',
      '• Saldo comprometido: (consumido + reservado) ÷ franquia. Atenção a partir de 90%, crítico a partir de 100%.',
      'Com menos de 1 semana útil decorrida, ritmo e projeção ficam como "poucos dados".'];
  };
  const healthChip = hl => hl ? `<span class="health ${H_CLASS[hl.level] || 'h-grey'}"${Tip.attr((hl.kind === 'ESCOPO' ? 'Saúde da entrega: ' : 'Saúde das horas: ') + hl.label, healthTip(hl))}><i></i>${esc(hl.label)}</span>` : '<span class="small">—</span>';
  const healthSub = (hl, k) => !hl ? '' : (hl.level === 'CONCLUIDO' || hl.level === 'CONCLUIDO_ESTOURO' || hl.level === 'NAO_INICIADO') ? esc((hl.reasons || [])[0] || '')
    : hl.few_data ? 'Menos de 1 semana útil: poucos dados' : `${h(k.consumed)} de ${h(hl.expected)} esperadas até hoje · projeção ${h(hl.projected)} (${hl.projected_pct}%)`;

  function ritmoChart(hl, k) {
    const total = hl.business_days_total, last = hl.business_days_elapsed, contracted = Number(k.contracted);
    const top = Math.max(contracted * 1.2, Number(hl.projected) * 1.08, Number(k.consumed) * 1.08, 1);
    const W = 1040, H = 250, X0 = 56, X1 = W - 16, Y0 = H - 34, Y1 = 14;
    const X = d => X0 + (X1 - X0) * d / total, Y = v => Y0 - (Y0 - Y1) * v / top;
    const pts = (hl.series || []);
    const actual = pts.length ? pts.map(q => `${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(' ') : '';
    const step = top > 80 ? 20 : top > 40 ? 10 : 5;
    let grid = '';
    for (let v = 0; v <= top; v += step) grid += `<line x1="${X0}" y1="${Y(v).toFixed(1)}" x2="${X1}" y2="${Y(v).toFixed(1)}" stroke="#e4e4e4"/><text x="${X0 - 8}" y="${(Y(v) + 4).toFixed(1)}" fill="#777" text-anchor="end">${v}h</text>`;
    let xl = '';
    const weeks = Math.floor(total / 5);
    for (let w = 0; w <= weeks; w++) xl += `<text x="${X(w * 5).toFixed(1)}" y="${H - 12}" fill="#555" text-anchor="middle">${w === 0 ? 'início' : 'sem ' + w}</text>`;
    xl += `<text x="${X(total).toFixed(1)}" y="${H - 12}" fill="#555" text-anchor="end">fim</text>`;
    const over = Number(hl.projected) > contracted;
    return `<svg class="rt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Horas acumuladas contra o ritmo orçado e a projeção" font-size="12">${grid}
      <line x1="${X0}" y1="${Y(contracted).toFixed(1)}" x2="${X1}" y2="${Y(contracted).toFixed(1)}" stroke="#c0392b" stroke-dasharray="6 4" stroke-width="1.5"/>
      <text x="${X0 + 6}" y="${(Y(contracted) - 6).toFixed(1)}" fill="#c0392b">Franquia ${h(contracted)}</text>
      <polyline points="${X(0)},${Y(0)} ${X(total).toFixed(1)},${Y(contracted).toFixed(1)}" fill="none" stroke="#9a9a9a" stroke-width="2" stroke-dasharray="3 3"/>
      ${actual ? `<polyline points="${actual}" fill="none" stroke="#ff5000" stroke-width="3" stroke-linejoin="round"/>` : ''}
      ${last > 0 ? `<polyline points="${X(last).toFixed(1)},${Y(k.consumed).toFixed(1)} ${X(total).toFixed(1)},${Y(hl.projected).toFixed(1)}" fill="none" stroke="${over ? '#c0392b' : '#ff5000'}" stroke-width="2.5" stroke-dasharray="7 5"/>
        <circle cx="${X(last).toFixed(1)}" cy="${Y(k.consumed).toFixed(1)}" r="5" fill="#ff5000"/>
        <text x="${(X(last) - 10).toFixed(1)}" y="${(Y(k.consumed) - 10).toFixed(1)}" fill="#ff5000" font-weight="700" text-anchor="end">hoje: ${h(k.consumed)}</text>
        <text x="${X1}" y="${(Y(hl.projected) + (hl.projected > contracted ? -8 : 16)).toFixed(1)}" fill="${over ? '#c0392b' : '#555'}" font-weight="700" text-anchor="end">projeção: ${h(hl.projected)}</text>` : ''}${xl}</svg>`;
  }

  function ritmoPanel(hl, k) {
    if (!hl) return '';
    const cls = H_CLASS[hl.level] || 'h-grey';
    const reasons = (hl.reasons || []).map(r => esc(r)).join(' ');
    const lead = hl.level === 'VERMELHO' ? 'Crítico: no ritmo atual a franquia estoura.' : hl.level === 'AMARELO' ? 'Atenção: o consumo está perto do limite da franquia.'
      : hl.level === 'VERDE' ? 'Saudável: o consumo está dentro do ritmo da franquia.' : hl.label + '.';
    const dims = hl.dims || [];
    const stats = dims.length ? `<div class="mini-kpis">
      <div class="mini"><span>Orçado por semana</span><b>${h(hl.weekly_budget)}</b></div>
      <div class="mini"><span>Consumido por semana (média)</span><b>${h(hl.weekly_actual)}</b></div>
      <div class="mini"><span>Esperado até hoje</span><b>${h(hl.expected)}</b></div>
      <div class="mini ${Number(hl.diff) > 0 ? 'neg' : ''}"><span>Consumido ${Number(hl.diff) > 0 ? 'acima' : 'abaixo'} do esperado</span><b>${Number(hl.diff) > 0 ? '+' : ''}${h(hl.diff)}</b></div></div>` : '';
    return `<div class="rt-panel"><div class="rt-alert ${cls}"><i></i><div><b>${esc(lead)}</b> ${reasons}
      ${dims.length ? `<span class="small">Franquia de ${h(k.contracted)} em ${hl.business_days_total} dias úteis (${String(hl.weeks_total).replace('.', ',')} semanas) = ${h(hl.weekly_budget)} por semana. Já passaram ${String(hl.weeks_elapsed).replace('.', ',')} semanas úteis.</span>` : ''}</div></div>
      ${dims.length ? `<div class="hdims rt-dims">${dims.map(d => `<div class="hdim ${d.level === 'NA' ? 'h-grey' : H_CLASS[d.level]}"><i></i><div><b>${esc(d.label)}</b><span>${esc(d.detail)}</span></div></div>`).join('')}</div>` : ''}
      ${stats}${dims.length && !hl.few_data ? `<div class="rt-wrap">${ritmoChart(hl, k)}<p class="hint">Linha laranja = horas acumuladas; tracejada cinza = ritmo orçado; tracejada colorida = projeção se o ritmo atual continuar. Semanas contadas em dias úteis (segunda a sexta, sem descontar feriados).</p></div>` : ''}</div>`;
  }

  function kpiCards(k, label) {
    const neg = Number(k.balance) < 0;
    return `<div class="mini-kpis">
      <div class="mini"><span>${esc(label || 'Horas fixadas')}</span><b>${h(k.contracted)}</b></div>
      <div class="mini accent"><span>Consumidas</span><b>${h(k.consumed)}</b></div>
      <div class="mini"><span>Reservadas (aprovado a realizar)</span><b>${h(k.reserved)}</b></div>
      <div class="mini ${neg ? 'neg' : ''}"><span>Saldo atual</span><b>${h(k.balance)}</b></div></div>`;
  }

  /** Fatura excedente: horas consumidas acima da franquia x valor da hora excedente negociado com o parceiro. */
  function billingCards(b, k) {
    if (!b) return '';
    const tip = (t, l) => Tip.attr(t, l);
    const over = Number(b.overage_hours) > 0;
    const rateOk = Number(b.overage_rate) > 0;
    const line = !rateOk ? 'Os valores da hora ainda não foram informados. Use <b>Editar projeto</b> e preencha <b>Hora excedente desenvolvimento parceiro (R$/h)</b> para ver aqui o valor da fatura excedente.'
      : over ? `Consumidas <b>${h(k.consumed)}</b> − franquia <b>${h(k.contracted)}</b> = <b>${h(b.overage_hours)}</b> excedentes × <b>${brl(b.overage_rate)}</b> por hora = <b>${brl(b.overage_value)}</b> de fatura excedente.`
      : `Consumidas <b>${h(k.consumed)}</b> de <b>${h(k.contracted)}</b> da franquia: <b>nenhuma hora excedente</b>, então não há fatura excedente a gerar.`;
    return `<h3 class="sub-h">Fatura excedente do período</h3><div class="mini-kpis fin wrapv">
      <div class="mini ${over ? 'neg' : ''}"${tip('Horas excedentes', [`= horas consumidas (${h(k.consumed)}) − horas da franquia (${h(k.contracted)})`, 'Só conta o que passou da franquia; se o consumo ficou abaixo, é zero.'])}><span>Horas excedentes</span><b>${h(b.overage_hours)}</b></div>
      <div class="mini"${tip('Valor da hora excedente', ['Valor hora/homem negociado com o parceiro para as horas acima da franquia.', '# Valor sem impostos acrescidos.', 'Para alterar, use "Editar projeto".'])}><span>Valor da hora excedente</span><b>${brl(b.overage_rate)}</b><em class="tax">sem impostos</em></div>
      <div class="mini bill ${over ? 'neg' : ''}"${tip('Fatura excedente a gerar', [`= horas excedentes (${h(b.overage_hours)}) × valor da hora excedente (${brl(b.overage_rate)})`, over ? 'É o valor da fatura que deve ser gerada além da franquia mensal.' : 'Nenhuma fatura excedente até agora.', '# Valor sem impostos acrescidos: impostos e retenções incidem à parte na emissão da nota.'])}><span>Fatura excedente a gerar</span><b>${brl(b.overage_value)}</b><em class="tax">sem impostos acrescidos</em></div></div>
      <p class="bill-line">${line}</p>
      <p class="bill-tax"><b>Atenção:</b> os valores desta tela são <b>sem impostos acrescidos</b>; os impostos incidem à parte na emissão da fatura.</p>
      ${Number(b.rate) > 0 ? `<p class="small bill-base">Franquia: ${h(k.contracted)} × ${brl(b.rate)} (hora desenvolvimento parceiro) = ${brl(b.base_value)}.</p>` : ''}`;
  }

  /** Escopo fechado: a demanda só é "entregue" quando tem apontamento vinculado a ela. */
  function scopeHealthNote(hl) {
    if (!hl) return '';
    const cls = H_CLASS[hl.level] || 'h-grey', dims = hl.dims || [];
    return `<div class="rt-panel"><div class="rt-alert ${cls}"><i></i><div><b>${esc(hl.label)}.</b> ${(hl.reasons || []).map(esc).join(' ')}</div></div>
      ${dims.length ? `<div class="hdims rt-dims" style="grid-template-columns:repeat(2,minmax(0,1fr))">${dims.map(d => `<div class="hdim ${H_CLASS[d.level] || 'h-grey'}"><i></i><div><b>${esc(d.label)}</b><span>${esc(d.detail)}</span></div></div>`).join('')}</div>` : ''}</div>`;
  }
  function scopeCards(sc) {
    return `<div class="mini-kpis">
      <div class="mini"><span>Demandas do escopo</span><b>${sc.total}</b></div>
      <div class="mini accent"><span>Entregues (com apontamento)</span><b>${sc.delivered}</b></div>
      <div class="mini"><span>Sem apontamento</span><b>${sc.no_entry}</b></div>
      <div class="mini ${sc.done_no_entry ? 'neg' : ''}"><span>Concluídas sem apontamento</span><b>${sc.done_no_entry}</b></div>
      <div class="mini"><span>Entregue do escopo</span><b>${sc.pct}%</b></div></div>`;
  }
  const brl = n => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const I_STATUS = { EMITIDA: ['Emitida', 'b-orange'], PAGA: ['Paga', 'b-green'], CANCELADA: ['Cancelada', 'b-grey'] };
  function financeCards(f) {
    return `<div class="mini-kpis fin">
      <div class="mini accent"><span>Valor Projeto (R$)</span><b>${brl(f.project_value)}</b></div>
      <div class="mini"><span>Faturado</span><b>${brl(f.invoiced)}</b></div>
      <div class="mini ${Number(f.to_invoice) < 0 ? 'neg' : ''}"><span>A faturar</span><b>${brl(f.to_invoice)}</b></div>
      <div class="mini"><span>Recebido</span><b>${brl(f.paid)}</b></div>
      <div class="mini"><span>Faturado do valor</span><b>${f.pct_invoiced}%</b></div></div>`;
  }
  const entryBadge = d => Number(d.entries) > 0 ? '<span class="badge b-green">Entregue</span>' : '<span class="badge b-grey">Sem apontamento</span>';

  // ------------------------------------------------------------------ vigência
  const overdue = p => p.end_date && p.status === 'ATIVO' && p.end_date < todayIso();
  const vigencia = p => p.end_date ? `<span class="small ${overdue(p) ? 'late-txt' : ''}">até ${fmt(p.end_date)}${overdue(p) ? ' · vigência encerrada' : ''}</span>` : '';
  const endedNote = p => overdue(p) ? '<span class="small late-txt">Vigência encerrada: encerre o projeto ou ajuste a data.</span>' : '';

  // ------------------------------------------------------------------ lista (guias por tipo de projeto)
  const KINDS = { CONTRATO: 'Contrato', ESCOPO: 'Escopo fechado', EVOL: 'Evolutivas', AVULSO: 'Avulsos' };
  const kindOf = p => isEvo(p) ? 'EVOL' : p.closed_scope ? 'ESCOPO' : p.recurring ? 'CONTRATO' : 'AVULSO';
  let listTab = 'CONTRATO';
  const pct = p => `<div class="pbar"><div class="pbar-track"><div class="pbar-fill${p >= 100 ? ' done' : ''}" style="width:${p}%"></div></div><span>${p}%</span></div>`;

  async function viewList() {
    const list = await api('GET', 'spot');
    list.forEach(p => { if (p.status === 'ENCERRADO') closedIds.add(p.id); else closedIds.delete(p.id); });
    const count = k => list.filter(p => kindOf(p) === k).length;
    if (!count(listTab) && listTab !== 'CONTRATO' && listTab !== 'ESCOPO' && listTab !== 'EVOL') listTab = 'CONTRATO';
    const kinds = ['CONTRATO', 'ESCOPO', 'EVOL'].concat(count('AVULSO') || listTab === 'AVULSO' ? ['AVULSO'] : []);
    const rows = list.filter(p => kindOf(p) === listTab);
    const acts = p => `<td class="acts">${p.recurring && !p.closed_scope ? `<button class="icon-btn" title="Copiar projeto (novo período)" aria-label="Copiar projeto spot" data-action="sp-copy-project" data-id="${p.id}">${ic('copy')}</button>` : ''}${p.status === 'ENCERRADO' && !isAdmin() ? '' : `<button class="icon-btn" title="Editar" aria-label="Editar projeto spot" data-action="sp-edit-project" data-id="${p.id}">${ic('edit')}</button>
          <button class="icon-btn del" title="Excluir" aria-label="Excluir projeto spot" data-action="sp-del-project" data-id="${p.id}">${ic('trash')}</button>`}</td>`;
    const name = p => `<td class="strong"><span class="nm-wrap">${Logo.avatar('S', p, 'sm')}<span class="nm-txt">${esc(p.name)}${p.recurring ? ' <span class="badge b-dark rec">Recorrente</span>' : ''}<span class="small">${esc(p.client || '—')}</span></span></span></td>`;
    const tableHours = () => `<table class="tbl"><thead><tr><th>Projeto</th><th>Saúde</th><th>Modelo</th><th class="num">Fixadas</th><th class="num">Consumidas</th><th class="num">Saldo atual</th><th>Último relatório</th><th>Situação</th><th></th></tr></thead><tbody>
        ${rows.map(p => `<tr class="click" data-go="#/spot/${p.id}">${name(p)}
          <td>${healthChip(p.health)}<span class="small">${healthSub(p.health, p.kpi)}</span></td>
          <td>${MODEL[p.hours_model]}<span class="small">${esc(p.period_label || '')}</span>${vigencia(p)}</td>
          <td class="num">${h(p.kpi.contracted)}</td><td class="num">${h(p.kpi.consumed)}</td>
          <td class="num strong ${Number(p.kpi.balance) < 0 ? 'late-txt' : ''}">${h(p.kpi.balance)}</td>
          <td>${p.last_report ? fmt(String(p.last_report).slice(0, 10)) : '—'}</td><td>${badge(S_STATUS, p.status)}</td>${acts(p)}</tr>`).join('')}</tbody></table>`;
    const tableScope = () => `<table class="tbl"><thead><tr><th>Projeto</th><th>Vigência</th><th>Entregas</th><th class="num">Financeiro</th><th class="num">Arquivos</th><th>Situação</th><th></th></tr></thead><tbody>
        ${rows.map(p => `<tr class="click" data-go="#/spot/${p.id}">${name(p)}
          <td>${fmt(p.start_date)}${p.end_date ? ' a ' + fmt(p.end_date) : ' em diante'}${vigencia(p)}</td>
          <td>${healthChip(p.scope.health)}${pct(p.scope.pct)}<span class="small">${p.scope.delivered} de ${p.scope.total} demanda(s) entregue(s)</span></td>
          <td class="num strong">${brl(p.project_value)}<span class="small">${brl(p.finance.invoiced)} faturado (${p.finance.pct_invoiced}%)</span></td>
          <td class="num">${p.scope.files}</td><td>${badge(S_STATUS, p.status)}</td>${acts(p)}</tr>`).join('')}</tbody></table>`;
    const tableEvo = () => `<table class="tbl"><thead><tr><th>Projeto</th><th>Tipo</th><th class="num">Pedidos</th><th class="num">Entregues</th><th class="num">Em andamento</th><th class="num">Na triagem</th><th class="num">Estimado / Executado</th><th class="num">Economia</th><th>Situação</th><th></th></tr></thead><tbody>
        ${rows.map(p => `<tr class="click" data-go="#/spot/${p.id}">${name(p)}<td>${esc(P_KIND[p.kind] || '')}</td>
          <td class="num strong">${p.evo.total}</td><td class="num">${p.evo.delivered}<span class="small">${p.evo.features} feature(s)</span></td><td class="num">${p.evo.doing}</td>
          <td class="num ${p.evo.triage ? 'late-txt' : ''}">${p.evo.triage}</td><td class="num">${p.evo.eco && p.evo.eco.features.length ? hh(p.evo.eco.estimated) + ' / ' + hh(p.evo.eco.executed) : '—'}</td><td class="num strong">${p.evo.eco && p.evo.eco.features.length && Number(p.evo.eco.rate) > 0 ? brl(p.evo.eco.avoided) : '—'}</td><td>${badge(S_STATUS, p.status)}</td>${acts(p)}</tr>`).join('')}</tbody></table>`;
    A().main.innerHTML = A().pageHead(['SysAttack', 'Projetos Spot'], 'Projetos Spot', 'Projetos ágeis por horas (contrato) ou de escopo fechado: consumo, demandas, entregas e relatórios de acompanhamento.') + `
      <section class="panel"><div class="panel-head"><div class="tabs" style="margin:0;border:0;flex:1">
        ${kinds.map(k => `<button class="tab ${listTab === k ? 'active' : ''}" data-action="sp-list-tab" data-kind="${k}">${KINDS[k]} (${count(k)})</button>`).join('')}</div>
        <button class="btn btn-primary btn-sm" data-action="sp-new">+ Novo projeto spot</button></div>
        <div class="table-wrap">${rows.length ? (listTab === 'ESCOPO' ? tableScope() : listTab === 'EVOL' ? tableEvo() : tableHours())
        : empty('Nenhum projeto nesta guia', listTab === 'ESCOPO' ? 'Cadastre um projeto marcando “Escopo fechado”: não controla horas, só escopo, demandas e entregas.' : listTab === 'EVOL' ? 'Cadastre um projeto do tipo “Evolutivas Salesforce” ou “Evolutivas Protheus” para reunir os pedidos que chegam por e-mail ou chamado TIFlux e as features entregues.' : 'Cadastre o projeto com as horas fixadas, lance as horas consumidas e gere o relatório semanal com o Claude.')}</div></section>`;
  }

  // ------------------------------------------------------------------ detalhe
  async function viewDetail(id) {
    if (st.id !== id) st = { id, tab: 'resumo', from: null, to: null, data: null, hours: [], demands: [], actions: [], reports: [] };
    const p = await api('GET', 'spot/' + id);
    st.data = p;
    if (p.status === 'ENCERRADO') closedIds.add(p.id); else closedIds.delete(p.id);
    const s = p.summary;
    if (isEvo(p)) await loadEvo();
    const tab = (k, label) => `<button class="tab ${st.tab === k ? 'active' : ''}" data-action="sp-tab" data-tab="${k}">${label}</button>`;
    A().main.innerHTML = A().pageHead(['SysAttack', { t: 'Projetos Spot', href: '#/spot' }, p.name], p.name, [p.client, (isEvo(p) ? P_KIND[p.kind] : p.closed_scope ? 'Escopo fechado' : MODEL[p.hours_model]) + (isEvo(p) ? '' : ' · ' + s.period_label)].filter(Boolean).join(' · '), Logo.avatar('S', p, 'lg')) + `
      ${isEvo(p) ? evoHead(p) : `      <section class="panel"><div class="panel-head"><h2 class="panel-title">Visão do período${(() => { const hl = p.closed_scope ? p.scope.health : s.health; return hl ? ' ' + healthChip(hl) : ''; })()}</h2><div class="bar-actions">
 <a class="btn btn-sm" href="#/spot">← Voltar</a> ${p.recurring && !p.closed_scope ? `<button class="btn btn-sm" data-action="sp-copy-project" data-id="${p.id}">Copiar projeto</button>` : ''}${locked() ? '' : `<button class="btn btn-sm" data-action="sp-edit-project" data-id="${p.id}">Editar projeto</button>`}</div></div>
        ${p.status === 'ENCERRADO' ? `<p class="hint ${locked() ? 'late-txt' : ''}" style="margin:0 0 16px"><b>Projeto encerrado.</b> ${locked() ? 'Somente um administrador pode alterá-lo.' : 'Como administrador, toda alteração exige uma justificativa e fica registrada no histórico.'}</p>` : ''}
        ${isEvo(p) ? evoCards(p.evo) : p.closed_scope ? scopeCards(p.scope) + scopeHealthNote(p.scope.health) + financeCards(p.finance) : kpiCards(s.kpi, p.hours_model === 'MENSAL' ? 'Franquia' : 'Pacote') + ritmoPanel(s.health, s.kpi) + billingCards(s.billing, s.kpi)}
        <dl class="meta-grid"><div><dt>Situação</dt><dd>${badge(S_STATUS, p.status)}</dd></div><div><dt>Fornecedor / equipe</dt><dd>${esc(p.provider || '—')}</dd></div>
        <div><dt>Início</dt><dd>${fmt(p.start_date)}</dd></div><div><dt>Data final</dt><dd>${p.end_date ? fmt(p.end_date) : '—'}${endedNote(p)}</dd></div><div><dt>Tipo</dt><dd>${isEvo(p) ? `<span class="badge b-dark">${esc(P_KIND[p.kind])}</span>` : p.closed_scope ? '<span class="badge b-dark">Escopo fechado</span>' : p.recurring ? '<span class="badge b-dark">Contrato recorrente</span>' : 'Avulso'}</dd></div><div class="wide"><dt>Participantes do comitê</dt><dd>${esc(p.participants || '—')}</dd></div>
        <div class="wide"><dt>Destinatários</dt><dd>${esc(String(p.recipients || '—').split(/\s*[,;]\s*/).join(', '))}</dd></div></dl>
        ${p.description ? `<p class="scope-text">${esc(p.description)}</p>` : ''}</section>`}
      <section class="panel"><div class="panel-head"><div class="tabs" style="margin:0;border:0;flex:1;flex-wrap:wrap">
        ${isEvo(p) ? tab('resumo', 'Visão geral') + tab('demandas', 'Demandas') + tab('features', 'Features entregues') + tab('economia', 'Economia') + tab('relatorio', 'Relatório') : tab('resumo', 'Resumo') + (p.closed_scope ? tab('escopo', 'Escopo') + tab('financeiro', 'Financeiro') : '') + tab('horas', p.closed_scope ? 'Apontamentos' : 'Apontamentos de horas') + tab('demandas', 'Demandas') + (p.closed_scope ? tab('tradicional', 'Relatório tradicional') : '') + tab('relatorios', 'Relatórios com IA')}</div>
        <div class="bar-actions" id="sp-actions"></div></div><div id="sp-body"></div></section>`;
    await renderTab();
  }

  // ------------------------------------------------------------------ projeto evolutivo: jornada de atendimento e features
  const dayN = (a, b) => Math.max(0, Math.round((new Date(String(b).slice(0, 10)) - new Date(String(a).slice(0, 10))) / 86400000));
  const isOpenReq = r => r.status !== 'ENTREGUE' && r.status !== 'RECUSADA';
  const ageTxt = n => n === 0 ? 'hoje' : n === 1 ? '1 dia' : n + ' dias';
  const hasDoc = f => !!f.documentation || (st.ffiles || []).some(x => x.feature_id === f.id);

  async function loadEvo() {
    const id = st.id;
    [st.requests, st.rfiles, st.features, st.ffiles] = await Promise.all([api('GET', `spot/${id}/requests`), api('GET', `spot/${id}/request-files`), api('GET', `spot/${id}/features`), api('GET', `spot/${id}/feature-files`)]);
  }

  const hh = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' h';
  /** Placar de economia: o que o time externo estimou x o que o time interno gastou. */
  function ecoPanel(p) {
    const c = p.evo.eco;
    if (!c) return '';
    const EX = extName(p.kind);
    const miss = c.no_estimate ? `<p class="hint eco-warn">${c.no_estimate} demanda(s) entregue(s) sem estimativa d${EX === 'Beecloud' ? 'a' : 'o'} ${EX} ficaram fora do cálculo.</p>` : '';
    if (!c.features.length) return `<div class="eco"><h3 class="evo-h">Economia com o time interno</h3><p class="hint" style="margin:0">Ainda sem dados. Informe a <b>Estimativa ${EX} (h)</b> nas demandas e o <b>Esforço (h)</b> do time interno na feature entregue para ver quanto deixamos de gastar.</p>${miss}</div>`;
    const mx = Math.max(...c.features.map(f => Math.max(f.estimated, f.executed)), 1);
    const rate = Number(c.rate) > 0;
    return `<div class="eco"><h3 class="evo-h">Economia com o time interno</h3>
      <div class="eco-cards">
        <div class="eco-c"><span>Estimado pel${EX === 'Beecloud' ? 'a' : 'o'} ${EX}</span><b>${hh(c.estimated)}</b>${rate ? `<small>${brl(c.avoided)} se fosse externo</small>` : ''}</div>
        <div class="eco-c"><span>Executado pelo time interno</span><b>${hh(c.executed)}</b></div>
        <div class="eco-c"><span>Horas a menos</span><b class="${c.saved_hours >= 0 ? 'pos' : 'neg'}">${hh(c.saved_hours)}</b><small>${c.saved_pct}% da estimativa</small></div>
        <div class="eco-c eco-main"><span>Deixamos de gastar</span><b>${rate ? brl(c.avoided) : '—'}</b>${rate ? `<small>${hh(c.estimated)} × ${brl(c.rate)}/h</small>` : '<small>Informe o valor da hora do time externo em Editar projeto</small>'}</div>
      </div>
      <ul class="eco-bars" aria-label="Estimado x executado por feature">${c.features.map(f => `<li><span class="eco-n"><b>${fmtNo(f.number)}</b> ${esc(f.name)}</span>
        <span class="eco-b"><i class="est" style="width:${(f.estimated / mx * 100).toFixed(1)}%"></i><em>${hh(f.estimated)} estimado</em></span>
        <span class="eco-b"><i class="exe" style="width:${(f.executed / mx * 100).toFixed(1)}%"></i><em>${hh(f.executed)} executado</em></span></li>`).join('')}</ul>${miss}</div>`;
  }

  /** Topo do projeto evolutivo: a jornada em quatro etapas e os números que o dono precisa ver primeiro. */
  function evoHead(p) {
    const rq = st.requests || [], e = p.evo;
    const by = k => rq.filter(r => r.status === k).length;
    const done = rq.filter(r => r.status === 'ENTREGUE' && r.delivered_at);
    const avg = done.length ? Math.round(done.reduce((t, r) => t + dayN(r.received_at, r.delivered_at), 0) / done.length) : null;
    const open = rq.filter(isOpenReq), oldest = open.length ? Math.max(...open.map(r => dayN(r.received_at, todayIso()))) : null;
    const nodoc = (st.features || []).filter(f => !hasDoc(f)).length;
    const step = (k, label, n, cls) => `<button type="button" class="jr-step ${cls}" data-action="sp-jr" data-f="${k}" aria-label="${label}: ${n}. Ver demandas"><b>${n}</b><span>${label}</span></button>`;
    const ins = (l, v, cls, act) => `<${act ? 'button type="button" data-action="' + act + '"' : 'div'} class="jr-ins ${cls || ''}"><span>${l}</span><b>${v}</b></${act ? 'button' : 'div'}>`;
    return `<section class="panel evo-head"><div class="panel-head"><h2 class="panel-title">Jornada de atendimento</h2><div class="bar-actions">
      <a class="btn btn-sm" href="#/spot">← Voltar</a>${locked() ? '' : `<button class="btn btn-sm" data-action="sp-edit-project" data-id="${p.id}">Editar projeto</button>`}</div></div>
      ${p.status === 'ENCERRADO' ? `<p class="hint ${locked() ? 'late-txt' : ''}" style="margin:0 0 16px"><b>Projeto encerrado.</b> ${locked() ? 'Somente um administrador pode alterá-lo.' : 'Como administrador, toda alteração exige uma justificativa e fica registrada no histórico.'}</p>` : ''}
      ${p.billing_note ? `<p class="hint" style="margin:0 0 16px"><b>Observação:</b> ${esc(p.billing_note)}</p>` : ''}
      <ol class="jr" aria-label="Etapas do atendimento">
        <li>${step('TRIAGEM', 'Triagem', by('TRIAGEM'), 'g')}</li><li>${step('EM_ESTIMATIVA', 'Em estimativa', by('EM_ESTIMATIVA'), 'o')}</li><li>${step('ESTIMADO', 'Estimado', by('ESTIMADO'), 'd')}</li><li>${step('EM_DESENVOLVIMENTO', 'Em desenvolvimento', by('EM_DESENVOLVIMENTO'), 'o')}</li>
        <li>${step('EM_HOMOLOGACAO', 'Em homologação', by('EM_HOMOLOGACAO'), 'd')}</li><li>${step('ENTREGUE', 'Entregue', by('ENTREGUE'), 'v')}</li></ol>
      <p class="jr-note">${e.total} pedido(s) recebido(s)${e.refused ? ` · <button type="button" class="linkish" data-action="sp-jr" data-f="RECUSADA">${e.refused} recusado(s)</button>` : ''}</p>
      <div class="jr-insights">${ins('Features geradas', e.features, '', 'sp-jr-feat')}${ins('Tempo médio de atendimento', avg === null ? '—' : ageTxt(avg), '')}${ins('Mais antigo em aberto', oldest === null ? '—' : ageTxt(oldest), oldest > 15 ? 'neg' : '')}${ins('Features sem documentação', nodoc, nodoc ? 'warn' : '', nodoc ? 'sp-jr-feat' : '')}</div>
      ${ecoPanel(p)}
      <details class="jr-det"><summary>Detalhes do projeto</summary>
        <dl class="meta-grid"><div><dt>Situação</dt><dd>${badge(S_STATUS, p.status)}</dd></div><div><dt>Tipo</dt><dd><span class="badge b-dark">${esc(P_KIND[p.kind])}</span></dd></div><div><dt>Fornecedor / equipe</dt><dd>${esc(p.provider || '—')}</dd></div>
        <div><dt>Início</dt><dd>${fmt(p.start_date)}</dd></div><div><dt>Data final</dt><dd>${p.end_date ? fmt(p.end_date) : '—'}${endedNote(p)}</dd></div><div class="wide"><dt>Participantes do comitê</dt><dd>${esc(p.participants || '—')}</dd></div>
        <div class="wide"><dt>Destinatários</dt><dd>${esc(String(p.recipients || '—').split(/\s*[,;]\s*/).join(', '))}</dd></div></dl>
        ${p.description ? `<p class="scope-text">${esc(p.description)}</p>` : ''}</details></section>`;
  }

  const ftEco = (f, rows) => { const est = rows.filter(r => r.feature_id === f.id && r.status === 'ENTREGUE').reduce((s, r) => s + Number(r.estimate_hours || 0), 0), ex = Number(f.effort_hours || 0); return est > 0 || ex > 0 ? `<p class="ft-eco"><b>Estimado × Executado:</b> ${est > 0 ? hh(est) : 'sem estimativa'} × ${ex > 0 ? hh(ex) : 'sem esforço'}${est > 0 && ex > 0 ? ` · <b class="${est >= ex ? 'pos' : 'neg'}">${est >= ex ? 'economia de ' : 'acima em '}${hh(Math.abs(est - ex))}</b>` : ''}</p>` : ''; };
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  /** Aba Economia: o que o time interno devolveu à empresa, mês a mês e por feature (para mostrar à diretoria). */
  function ecoTab(p) {
    const c = p.evo.eco, rate = Number(c.rate) || 0, est = Number(c.estimated), exe = Number(c.executed);
    const EX = extName(p.kind);
    if (!c.features.length) return `<p class="hint">Ainda sem dados de economia.</p>${empty('Sem economia calculada', `Informe a Estimativa ${EX} (h) nas demandas e o Esforço (h) do time interno na feature entregue. Em Editar projeto, informe o valor da hora do time externo.`)}${c.no_estimate ? `<p class="hint eco-warn">${c.no_estimate} demanda(s) entregue(s) sem estimativa.</p>` : ''}`;
    const money = rate > 0, unit = v => money ? brl(v * rate) : hh(v);
    // eixo = do início ao fim do projeto (sem data final, até hoje). Período de até 4 meses: por dia; maior: por mês. O acumulado só avança até hoje.
    const today = todayIso(), s0 = String(p.start_date || '').slice(0, 10) || (c.dates[0] ? c.dates[0].date : today);
    let e0 = String(p.end_date || '').slice(0, 10) || today; if (e0 < s0) e0 = today;
    const dayMs = 86400000, span = Math.round((new Date(e0) - new Date(s0)) / dayMs), daily = span <= 124;
    const series = [];
    if (daily) {
      const byD = {}; c.dates.forEach(d => { byD[d.date] = (byD[d.date] || 0) + Number(d.estimated); });
      let acc = Object.entries(byD).filter(([d]) => d < s0).reduce((s, [, v]) => s + v, 0);
      const step = Math.max(1, Math.ceil(span / 10));
      for (let i = 0; i <= span; i++) { const d = new Date(new Date(s0).getTime() + i * dayMs).toISOString().slice(0, 10); if (d <= today) acc += byD[d] || 0; if (i % step === 0 || i === span) series.push({ k: d, v: d <= today ? acc : null, label: d.slice(8) + '/' + d.slice(5, 7) }); else if (d <= today && byD[d]) series.push({ k: d, v: acc, label: '' }); }
      series.sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : 0);
    } else {
      const by = Object.fromEntries(c.months.map(m => [m.month, Number(m.estimated)])), now = today.slice(0, 7), first = s0.slice(0, 7), endK = e0.slice(0, 7);
      let [y, m] = first.split('-').map(Number), acc = 0;
      for (let i = 0; i < 60; i++) { const k = `${y}-${String(m).padStart(2, '0')}`; if (k > endK && !(k <= now && by[k])) break; if (k <= now) acc += by[k] || 0; series.push({ k, v: k <= now ? acc : null, label: MES[m - 1] + (m === 1 || !series.length ? ' ' + String(y).slice(2) : '') }); if (++m > 12) { m = 1; y++; } }
    }
    const pts = series.filter(s => s.v !== null);
    const W = 520, H = 190, L = 24, R = 24, T = 14, B = 26, mx = Math.max(...pts.map(s => s.v), 1);
    const tpos = daily ? (new Date(s0) && (s => (new Date(s.k) - new Date(s0)) / dayMs / Math.max(span, 1))) : null; const X = i => L + (series.length < 2 ? (W - L - R) / 2 : (daily ? tpos(series[i]) : i / (series.length - 1)) * (W - L - R)), Y = v => T + (H - T - B) * (1 - v / mx);
    const chart = series.length ? `<svg viewBox="0 0 ${W} ${H}" class="eco-svg" role="img" aria-label="${money ? 'Reais' : 'Horas'} que deixamos de gastar por mês, acumulado, de ${s0} a ${e0}">
      ${[0, .5, 1].map(f => `<line x1="${L}" x2="${W - R}" y1="${Y(mx * f)}" y2="${Y(mx * f)}" stroke="#e5e5e5"/>`).join('')}
      <polyline fill="none" stroke="#1a7f37" stroke-width="3" points="${series.map((s, i) => s.v === null ? '' : `${X(i)},${Y(s.v)}`).filter(Boolean).join(' ')}"/>
      ${series.map((s, i) => `${s.v === null || !s.label ? '' : `<circle cx="${X(i)}" cy="${Y(s.v)}" r="4" fill="#1a7f37"><title>${s.label}: ${unit(s.v)}</title></circle>`}${s.label ? `<text x="${X(i)}" y="${H - 8}" font-size="11" fill="#666" text-anchor="middle">${s.label}</text>` : ''}`).join('')}</svg>` : '';
    const items = [...c.features].sort((a, b) => b.estimated - a.estimated);
    const mxf = Math.max(...items.map(f => Number(f.estimated)), 1);
    const eff = est > 0 ? Math.round(exe / est * 100) : 0, saved = est - exe;
    return `<div class="eco-tab">
      <div class="eco-top"><div><span class="eco-k">${money ? 'Deixamos de gastar' : 'Horas estimadas pelo time externo'}</span><b class="eco-big">${money ? brl(c.avoided) : hh(est)}</b>
        <p class="eco-p">Com o time interno entregamos <b>${c.demands} demanda(s) em ${hh(exe)}</b>. O time externo (${EX}) estimou <b>${hh(est)}</b>${money ? ` a <b>${brl(rate)}/h</b>` : ''}. Foram <b class="${saved >= 0 ? 'pos' : 'neg'}">${hh(Math.abs(saved))} ${saved >= 0 ? 'a menos' : 'a mais'}</b> (${Math.abs(100 - eff)}%).</p>
        ${money ? '' : '<p class="hint">Informe o valor da hora do time externo em Editar projeto para ver o valor em reais.</p>'}</div>
        <div><span class="eco-k">${money ? 'R$ que deixamos de gastar, acumulado' + (daily ? ' (por dia)' : ' (por mês)') : 'Horas estimadas, acumuladas' + (daily ? ' (por dia)' : ' (por mês)')}</span>${chart}</div></div>
      <div class="eco-cards">
        <div class="eco-c"><span>Estimado ${EX}</span><b>${hh(est)}</b></div>
        <div class="eco-c"><span>Executado interno</span><b>${hh(exe)}</b></div>
        <div class="eco-c"><span>Eficiência (executado ÷ estimado)</span><b>${eff}%</b></div>
        <div class="eco-c"><span>Demandas sem estimativa</span><b class="${c.no_estimate ? 'neg' : ''}">${c.no_estimate}</b><small>não entram no cálculo</small></div></div>
      <h3 class="evo-h" style="margin-top:24px">Features que mais economizaram</h3>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Feature</th><th class="num">Estimado</th><th class="num">Executado</th><th class="num">${money ? 'Deixamos de gastar' : 'Horas a menos'}</th></tr></thead><tbody>
      ${items.map(f => { const d = Number(f.estimated) - Number(f.executed); return `<tr><td><span class="badge b-dark">${fmtNo(f.number)}</span> <b>${esc(f.name)}</b><span class="eco-b" style="margin-top:8px"><i class="${d >= 0 ? 'exe' : 'bad'}" style="width:${(Number(f.estimated) / mxf * 100).toFixed(1)}%"></i></span></td>
        <td class="num">${hh(f.estimated)}</td><td class="num ${d < 0 ? 'neg' : ''}">${hh(f.executed)}</td><td class="num strong ${d < 0 ? 'neg' : 'pos'}">${money ? brl(Number(f.estimated) * rate) : (d >= 0 ? '' : '− ') + hh(Math.abs(d))}${money && d < 0 ? `<span class="small neg">${hh(Math.abs(d))} acima da estimativa</span>` : ''}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="hint" style="margin-top:8px">Como é calculado: R$ = estimativa ${EX} (h) × valor/hora do time externo. Só entram demandas entregues que tiveram estimativa e features com esforço informado; o mês é o da entrega.</p></div>`;
  }

  /** HTML do relatório do projeto evolutivo. Só tabelas e estilos inline (Outlook), classes só para o ajuste em telas estreitas. */
  const T0 = ' role="presentation" cellpadding="0" cellspacing="0" border="0"';
  function evoReportHtml(p, rows, feats, o) {
    const INK = '#1a1a1a', MUTED = '#5f5f66', LINE = '#dddde0', ORANGE = '#f45200', SOFT = '#f6f6f4';
    const EXN = extName(p.kind), EXP = EXN === 'Beecloud' ? 'pela' : 'pelo';
    const inP = d => d && (!o.from || String(d).slice(0, 10) >= o.from) && (!o.to || String(d).slice(0, 10) <= o.to);
    const rq = rows.filter(r => !o.from && !o.to ? true : inP(r.received_at) || inP(r.delivered_at));
    const fs = feats.filter(f => !o.from && !o.to ? true : rows.some(r => r.feature_id === f.id && inP(r.delivered_at)));
    const cnt = k => rq.filter(r => r.status === k).length;
    const gap = n => `<table${T0} width="100%"><tr><td height="${n}" style="height:${n}px;font-size:1px;line-height:1px">&nbsp;</td></tr></table>`;
    const sec = s => `${gap(10)}<table${T0} width="100%"><tr><td style="padding:12px 0 8px;font-size:18px;font-weight:bold;color:${INK};border-bottom:2px solid ${ORANGE}">${s}</td></tr></table>${gap(10)}`;
    const note = s => `<p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:${MUTED}">${s}</p>`;
    const cells = list => { const w = Math.floor(100 / list.length); return `<table${T0} width="100%"><tr>${list.map(([l, v]) => `<td class="stc" width="${w}%" valign="top" align="center" bgcolor="${SOFT}" style="background-color:${SOFT};padding:12px 8px;border:1px solid ${LINE};text-align:center"><div style="font-size:24px;line-height:1.2;font-weight:bold;color:${INK}">${v}</div><div style="font-size:12px;line-height:1.3;color:${MUTED}">${l}</div></td>`).join('')}</tr></table>`; };
    const th = (s, al) => `<td bgcolor="${SOFT}" style="background-color:${SOFT};padding:8px 8px;border-bottom:2px solid ${INK};font-size:12px;font-weight:bold;text-align:${al || 'left'}">${s}</td>`;
    const td = (s, al) => `<td valign="top" style="padding:8px 8px;border-bottom:1px solid ${LINE};font-size:13px;line-height:1.4;text-align:${al || 'left'}">${s}</td>`;
    let b = `<table${T0} width="100%"><tr><td width="4" bgcolor="${ORANGE}" style="background-color:${ORANGE};font-size:1px">&nbsp;</td><td style="padding:2px 0 2px 16px"><div style="font-size:13px;color:${MUTED}">${esc(P_KIND[p.kind] || 'Projeto evolutivo')}${p.client ? ' · ' + esc(p.client) : ''}</div>
      <div style="font-size:26px;line-height:1.2;font-weight:bold;color:${INK};padding:2px 0">${esc(p.name)}</div>
      <div style="font-size:13px;color:${MUTED}">Período: ${o.from || o.to ? `${o.from ? fmt(o.from) : 'início'} a ${o.to ? fmt(o.to) : 'hoje'}` : 'todo o período'} · Emitido em ${fmt(todayIso())}</div>${p.billing_note ? `<div style="font-size:13px;color:${MUTED};padding-top:4px"><b>Observação:</b> ${esc(p.billing_note)}</div>` : ''}</td></tr></table>`;
    if (o.sum) {
      b += sec('Resumo') + cells([['Pedidos', rq.length], ['Triagem', cnt('TRIAGEM')], ['Em estimativa', cnt('EM_ESTIMATIVA')], ['Estimado', cnt('ESTIMADO')]]) + gap(8)
        + cells([['Em desenvolvimento', cnt('EM_DESENVOLVIMENTO')], ['Em homologação', cnt('EM_HOMOLOGACAO')], ['Entregue', cnt('ENTREGUE')]].concat(cnt('RECUSADA') ? [['Recusada', cnt('RECUSADA')]] : []))
        + note(`${fs.length} feature(s) entregue(s) no período.`);
    }
    if (o.eco) {
      const c = p.evo.eco, rate = Number(c.rate) > 0, items = c.features.filter(f => fs.some(x => x.id === f.id));
      const est = items.reduce((s, f) => s + Number(f.estimated), 0), ex = items.reduce((s, f) => s + Number(f.executed), 0);
      b += sec('Economia com o time interno');
      b += items.length ? cells([[`Estimado ${EXP} ${EXN}`, hh(est)], ['Executado pelo time interno', hh(ex)], ['Horas a menos', hh(est - ex)], ['Deixamos de gastar', rate ? brl(est * Number(c.rate)) : '—']]) + gap(10)
        + `<table${T0} width="100%"><tr>${th('Feature')}${th('Estimado', 'right')}${th('Executado', 'right')}</tr>${items.map(f => `<tr>${td(`<b>${fmtNo(f.number)}</b> ${esc(f.name)}`)}${td(hh(f.estimated), 'right')}${td(hh(f.executed), 'right')}</tr>`).join('')}</table>`
        + (rate ? note(`Valor evitado = horas estimadas ${EXP} ${EXN} × ${brl(c.rate)}/h.`) : '')
        : note('Sem features com estimativa e esforço informados no período.');
    }
    if (o.feat) {
      b += sec('Features entregues') + (fs.length ? fs.map(f => { const rs = rows.filter(r => r.feature_id === f.id), fl = (st.ffiles || []).filter(x => x.feature_id === f.id);
        return `<table${T0} width="100%" style="page-break-inside:avoid"><tr><td width="4" bgcolor="${ORANGE}" style="background-color:${ORANGE};font-size:1px">&nbsp;</td><td bgcolor="#ffffff" style="background-color:#ffffff;padding:12px 16px;border:1px solid ${LINE};border-left:0">
        <div style="font-size:15px;line-height:1.4"><b>${fmtNo(f.number)} · ${esc(f.name)}</b>${f.module ? ` <span style="color:${MUTED}">(${esc(f.module)})</span>` : ''}</div>
        ${Number(f.effort_hours) > 0 ? `<div style="font-size:12px;color:${MUTED}">Esforço do time interno: ${hh(f.effort_hours)}</div>` : ''}
        <p style="margin:8px 0;font-size:13px;line-height:1.5">${f.documentation ? esc(f.documentation).replace(/\n/g, '<br>') : '<i>Sem descrição do que foi feito.</i>'}</p>
        ${fl.length ? `<div style="font-size:12px;color:${MUTED}">Anexos: ${fl.map(x => esc(x.file_name)).join(', ')}</div>` : ''}
        ${rs.map(r => `<div style="font-size:12px;line-height:1.4;margin-top:8px"><b>Pedido:</b> ${esc(r.title)}${r.requester ? ' · ' + esc(r.requester) : ''}${r.validated_by ? ' · validado por ' + esc(r.validated_by) : ''}${r.delivered_at ? ' · entregue em ' + fmt(String(r.delivered_at).slice(0, 10)) : ''}</div>`).join('')}</td></tr></table>${gap(10)}`; }).join('') : note('Nenhuma feature entregue no período.'));
    }
    if (o.dem) {
      b += sec('Demandas') + (rq.length ? `<table${T0} width="100%"><tr>${th('Pedido')}${th('Situação')}${th('Feature')}</tr>${rq.map(r => `<tr>${td(`<b>${esc(r.title)}</b><div style="font-size:12px;color:${MUTED}">${fmt(String(r.received_at).slice(0, 10))} · ${esc(r.ticket_no || (r.channel === 'EMAIL' ? 'E-mail' : 'TIFlux'))}${r.requester ? ' · ' + esc(r.requester) : ''}</div>`)}${td(esc(R_STATUS[r.status][0]))}${td(r.feature_id ? fmtNo(r.feature_no) : '—')}</tr>`).join('')}</table>` : note('Nenhum pedido no período.'));
    }
    return b;
  }
  const evoReportTitle = (p, o) => `Relatório · ${p.name}${o.from || o.to ? ' · ' + (o.from ? fmt(o.from) : 'início') + ' a ' + (o.to ? fmt(o.to) : 'hoje') : ''}`;
  const EVO_CSS = "body,table,td,th,p{font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:#1a1a1a}table{border-collapse:collapse}img{border:0}@media only screen and (max-width:620px){.stc{display:inline-block!important;width:48%!important;box-sizing:border-box!important;vertical-align:top}.pad{padding:12px 8px 24px!important}.cp{padding:16px 16px!important}}@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{margin:14mm}}";
  /** Documento completo (preview, download e edição): mesma moldura que o servidor usa. Só o miolo (#rb) é editável. */
  const evoReportDoc = (title, body, logo) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${EVO_CSS}#rb:focus{outline:none}</style></head><body bgcolor="#f6f6f4" style="margin:0;background-color:#f6f6f4;font-size:14px"><table${T0} width="100%" bgcolor="#f6f6f4"><tr><td align="center" class="pad" style="padding:24px 16px 40px"><table${T0} width="100%" style="max-width:760px"><tr><td bgcolor="#ffffff" class="cp" style="background-color:#ffffff;padding:24px 32px">
    <table${T0} width="100%"><tr><td valign="middle" style="padding:0 0 16px"><img src="${logo}" alt="Momesso" width="150" style="display:block;border:0;width:150px;height:auto"></td><td valign="middle" align="right" style="padding:0 0 16px;font-size:12px;color:#888888">Relatório do projeto</td></tr><tr><td colspan="2" height="1" bgcolor="#e3e3e3" style="background-color:#e3e3e3;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td colspan="2" height="18" style="font-size:1px;line-height:1px">&nbsp;</td></tr></table>
    <div id="rb">${body}</div></td></tr></table></td></tr></table></body></html>`;
  const EVO_LOGO = 'img/logo-light-bg.png';
  /** Para baixar o HTML: a logo vai embutida (data URI), assim o arquivo funciona em qualquer lugar. */
  async function evoLogoData() {
    try { const r = await fetch(EVO_LOGO); const bl = await r.blob(); return await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(bl); }); } catch (e) { return EVO_LOGO; }
  }

  function renderEvoReport(host, p, rows) {
    const o = st.rep = st.rep || { from: '', to: '', sum: true, eco: true, feat: true, dem: true };
    host.innerHTML = `<div class="rp-tools"><div class="fgrid" style="gap:8px 16px;align-items:end;max-width:480px">
      <div class="field"><label for="rpf">De</label><input id="rpf" type="date" value="${o.from}"></div><div class="field"><label for="rpt">Até</label><input id="rpt" type="date" value="${o.to}"></div>
      </div><div style="display:flex;gap:8px 24px;flex-wrap:wrap;margin-top:12px" role="group" aria-label="Seções do relatório">${[['sum', 'Resumo'], ['eco', 'Economia'], ['feat', 'Features entregues'], ['dem', 'Demandas']].map(([k, l]) => `<label style="display:inline-flex;gap:8px;align-items:center;background:none;border:0;padding:0;text-transform:none;letter-spacing:0;font-weight:400;font-size:14px;color:inherit"><input type="checkbox" data-rp="${k}"${o[k] ? ' checked' : ''} style="width:auto;margin:0"> ${l}</label>`).join('')}</div>
      <p class="hint" style="margin:8px 0">Confira o preview abaixo. Sem datas, o relatório traz todo o período.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${locked() ? '' : '<button class="btn btn-sm btn-primary" data-action="sp-rep-save">Gerar relatório</button>'}<button class="btn btn-sm" data-action="sp-rep-html">Baixar HTML</button><button class="btn btn-sm" data-action="sp-rep-pdf">Baixar PDF</button></div></div>
      <iframe class="preview" id="rp-frame" title="Preview do relatório" style="height:70vh;width:100%;border:1px solid var(--line,#ddd)"></iframe>
      <h3 class="evo-h" style="margin-top:24px">Relatórios gerados</h3><div id="rp-saved"></div>`;
    api('GET', `spot/${st.id}/reports?kind=evo`).then(list => {
      const box = document.getElementById('rp-saved'); if (!box) return;
      box.innerHTML = list.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Relatório</th><th>Gerado por</th><th>Envio</th><th></th></tr></thead><tbody>${list.map(r => `<tr class="click" data-action="sp-open-report" data-id="${r.id}"><td class="strong">${esc(r.title)}</td><td>${esc(r.created_by)}<span class="small">${esc(String(r.created_at).slice(0, 16).replace('T', ' '))}</span></td>
        <td>${r.sent_at ? `<span class="badge b-green">Enviado</span><span class="small">${fmt(String(r.sent_at).slice(0, 10))}</span>` : '<span class="badge b-grey">Não enviado</span>'}</td>
        <td class="acts">${locked() ? '' : `<button class="icon-btn" title="Editar" aria-label="Editar relatório" data-action="sp-edit-evo" data-id="${r.id}">${ic('edit')}</button><button class="icon-btn del" title="Excluir" aria-label="Excluir relatório" data-action="sp-del-report" data-id="${r.id}">${ic('trash')}</button>`}</td></tr>`).join('')}</tbody></table></div>`
        : empty('Nenhum relatório gerado', 'Confira o preview e clique em “Gerar relatório”: ele fica guardado aqui para editar, imprimir ou enviar por e-mail.');
    }).catch(() => {});
    const draw = () => { st.repBody = evoReportHtml(p, rows, st.features || [], o); st.repTitle = evoReportTitle(p, o); document.getElementById('rp-frame').srcdoc = evoReportDoc(st.repTitle, st.repBody, EVO_LOGO); };
    host.querySelector('#rpf').addEventListener('change', e => { o.from = e.target.value; draw(); });
    host.querySelector('#rpt').addEventListener('change', e => { o.to = e.target.value; draw(); });
    host.querySelectorAll('[data-rp]').forEach(c => c.addEventListener('change', () => { o[c.dataset.rp] = c.checked; draw(); }));
    draw();
  }

  const stageBadge = r => badge(R_STATUS, r.status);
  const clipsFor = r => { const fl = (st.rfiles || []).filter(f => f.request_id === r.id); return fl.length ? `<span class="small">${fl.map(f => `<a href="api/spot/rfiles/${f.id}/download" target="_blank" rel="noopener" title="${esc(f.file_name)}">📎 ${esc(f.file_name.length > 26 ? f.file_name.slice(0, 24) + '…' : f.file_name)}</a>`).join('<br>')}</span>` : ''; };

  async function renderEvoTab(host) {
    const p = st.data, rows = st.requests || [];
    const cut = (t, n = 140) => esc(t.length > n ? t.slice(0, n) + '…' : t);
    if (st.tab === 'resumo') {
      const open = rows.filter(isOpenReq).sort((a, b) => String(a.received_at).localeCompare(String(b.received_at)));
      const feats = (st.features || []).slice(0, 6);
      const ev = [];
      rows.forEach(r => { ev.push({ d: String(r.received_at).slice(0, 10), k: 'in', r }); if (r.status === 'ENTREGUE' && r.delivered_at) ev.push({ d: String(r.delivered_at).slice(0, 10), k: 'out', r }); });
      ev.sort((a, b) => b.d.localeCompare(a.d) || (a.k === 'out' ? -1 : 1));
      host.innerHTML = `<div class="evo-cols">
        <div><h3 class="evo-h">Precisa de atenção <span class="small" style="display:inline">(${open.length} em aberto, mais antigos primeiro)</span></h3>
        ${open.length ? `<ul class="ev-list">${open.slice(0, 8).map(r => { const n = dayN(r.received_at, todayIso()); return `<li class="ev-row"><div class="ev-main"><b>${esc(r.title)}</b><span class="small">${r.ticket_no ? ticketCell(p, r) + ' · ' : ''}${esc(R_CHANNEL[r.channel])}${r.requester ? ' · ' + esc(r.requester) : ''} · ${r.assignee ? esc(r.assignee) : '<span class="late-txt">sem responsável</span>'}</span></div><div class="ev-side">${stageBadge(r)}<span class="ev-age ${n > 15 ? 'late-txt' : ''}">${ageTxt(n)}</span></div></li>`; }).join('')}</ul>${open.length > 8 ? `<p class="hint"><button type="button" class="linkish" data-action="sp-jr" data-f="ABERTAS">Ver todos os ${open.length} em aberto</button></p>` : ''}`
        : empty('Nada em aberto', rows.length ? 'Todos os pedidos foram entregues ou recusados.' : 'Cadastre os pedidos na aba Demandas.')}</div>
        <div><h3 class="evo-h">Últimas features entregues</h3>
        ${feats.length ? `<div class="ft-grid">${feats.map(f => `<button type="button" class="ft-mini" data-action="sp-open-feat" data-id="${f.id}"><span class="badge b-dark">${fmtNo(f.number)}</span><b>${esc(f.name)}</b><span class="small">${f.module ? esc(f.module) + ' · ' : ''}${f.delivered_at ? fmt(String(f.delivered_at).slice(0, 10)) : ''}</span>${hasDoc(f) ? '' : '<span class="badge b-orange">sem documentação</span>'}</button>`).join('')}</div>` : empty('Nenhuma feature ainda', 'Ao entregar uma demanda, a feature aparece aqui.')}</div></div>
        <h3 class="evo-h" style="margin-top:24px">Linha do tempo <span class="small" style="display:inline">(últimas movimentações)</span></h3>
        ${ev.length ? `<ol class="tl-feed">${ev.slice(0, 14).map(x => `<li class="${x.k}"><time>${fmt(x.d)}</time><div>${x.k === 'out' ? `<b>Entregue${x.r.feature_no ? ' · ' + fmtNo(x.r.feature_no) + ' ' + esc(x.r.feature_name) : ''}</b><span class="small">${esc(x.r.title)}${x.r.assignee ? ' · ' + esc(x.r.assignee) : ''}${x.r.validated_by ? ' · validado por ' + esc(x.r.validated_by) : ''}</span>` : `<b>Pedido recebido</b><span class="small">${x.r.ticket_no ? ticketCell(p, x.r) + ' ' : ''}${esc(x.r.title)}${x.r.requester ? ' · ' + esc(x.r.requester) : ''} (${esc(R_CHANNEL[x.r.channel])})</span>`}</div></li>`).join('')}</ol>` : empty('Sem movimentações', 'Os pedidos recebidos e as entregas aparecem aqui em ordem de data.')}`;
    } else if (st.tab === 'demandas') {
      const f = st.reqFilter || 'ABERTAS', q0 = st.reqQ || '';
      const chip = (k, l) => `<button class="btn btn-sm${f === k ? ' btn-primary' : ''}" data-action="sp-req-filter" data-f="${k}">${l}</button>`;
      host.innerHTML = `<div class="ev-tools"><div class="ev-chips">${chip('ABERTAS', 'Em aberto')}${chip('EM_ESTIMATIVA', `Aguardando ${extName(p.kind)}`)}${chip('ENTREGUE', 'Entregues')}${chip('RECUSADA', 'Recusadas')}${chip('TODAS', 'Todas')}${chip('TIFLUX', 'TIFlux')}${chip('EMAIL', 'E-mail')}</div>
        <input type="search" id="rq-q" class="ev-search" placeholder="Buscar por pedido, solicitante, chamado ou feature" aria-label="Buscar demandas" value="${esc(q0)}"></div><div id="rq-list"></div>`;
      const draw = () => {
        const q = (st.reqQ || '').trim().toLowerCase();
        const shown = rows.filter(r => (f === 'TODAS' || (f === 'ABERTAS' ? isOpenReq(r) : f === 'TIFLUX' || f === 'EMAIL' ? r.channel === f : r.status === f))
          && (!q || [r.title, r.requester, r.ticket_no, r.feature_name, r.assignee, r.description].some(v => String(v || '').toLowerCase().includes(q))));
        const acts = r => locked() ? '' : `<span class="rq-acts"><button class="icon-btn" title="Editar" aria-label="Editar demanda" data-action="sp-edit-req" data-id="${r.id}">${ic('edit')}</button><button class="icon-btn del" title="Excluir" aria-label="Excluir demanda" data-action="sp-del-req" data-id="${r.id}">${ic('trash')}</button></span>`;
        const fact = (l, v) => v ? `<div><dt>${l}</dt><dd>${v}</dd></div>` : '';
        document.getElementById('rq-list').innerHTML = shown.length
          ? `<div class="rq-list">${shown.map(r => `<article class="rq-card st-${r.status}">
              <header><div class="rq-id">${ticketCell(p, r)}<span class="small">${esc(R_CHANNEL[r.channel])}</span></div><h4>${esc(r.title)}</h4><div class="rq-st">${stageBadge(r)}${acts(r)}</div></header>
              <dl class="rq-facts">${fact('Recebido', fmt(String(r.received_at).slice(0, 10)))}${fact('Solicitante', esc(r.requester || '—'))}${fact('Responsável do TI', esc(r.assignee || '—'))}${r.delivered_at ? fact('Entregue em', fmt(String(r.delivered_at).slice(0, 10))) : ''}${r.validated_by ? fact('Validado por', esc(r.validated_by)) : ''}${Number(r.estimate_hours) > 0 ? fact(`Estimativa ${extName(p.kind)}`, hh(r.estimate_hours)) : ''}${r.feature_id ? fact('Feature', `<span class="badge b-dark">${fmtNo(r.feature_no)}</span> ${esc(r.feature_name)}${r.feature_module ? ` <span class="small" style="display:inline">· ${esc(r.feature_module)}</span>` : ''}`) : ''}</dl>
              ${r.description || r.solution || clipsFor(r) ? `<div class="rq-txt">${r.description ? `<p><b>Pedido:</b> ${cut(r.description, 220)}</p>` : ''}${r.solution ? `<p><b>O que o TI fez:</b> ${cut(r.solution, 220)}</p>` : ''}${clipsFor(r)}</div>` : ''}</article>`).join('')}</div><p class="hint" style="margin-top:8px">${shown.length} de ${rows.length} pedido(s)</p>`
          : empty('Nenhum pedido neste filtro', rows.length ? 'Troque o filtro ou a busca para ver os demais.' : 'Use “+ Nova demanda” para registrar o que foi pedido por e-mail ou chamado TIFlux.');
      };
      draw();
      document.getElementById('rq-q').addEventListener('input', e => { st.reqQ = e.target.value; draw(); });
    } else if (st.tab === 'economia') {
      host.innerHTML = ecoTab(p);
    } else if (st.tab === 'relatorio') {
      renderEvoReport(host, p, rows);
    } else if (st.tab === 'features') {
      // filtros: tipo de objeto (módulo) e busca em texto
      const mk = f => String(f.module || '').trim().toLowerCase();
      const mods = new Map();
      (st.features || []).forEach(f => { const k = mk(f); const e = mods.get(k) || { label: String(f.module || '').trim() || 'Sem objeto', n: 0 }; e.n++; mods.set(k, e); });
      if (st.featFilter !== undefined && st.featFilter !== '*' && !mods.has(st.featFilter)) st.featFilter = '*';
      const ff = st.featFilter === undefined ? '*' : st.featFilter;
      const chips = (st.features || []).length > 1 && mods.size > 1 ? `<div class="ev-chips"><span class="small" style="display:inline">Tipo de objeto:</span><button class="btn btn-sm${ff === '*' ? ' btn-primary' : ''}" data-action="sp-feat-filter" data-m="*">Todos (${st.features.length})</button>${[...mods.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label, 'pt-BR')).map(([k, e]) => `<button class="btn btn-sm${ff === k ? ' btn-primary' : ''}" data-action="sp-feat-filter" data-m="${esc(k)}">${esc(e.label)} (${e.n})</button>`).join('')}</div>` : '';
      host.innerHTML = (st.features || []).length ? `<div class="ev-tools">${chips}<input type="search" id="ft-q" class="ev-search" placeholder="Buscar feature, documentação ou pedido" aria-label="Buscar features" value="${esc(st.featQ || '')}"><span class="ev-open"><button type="button" class="btn btn-sm" data-act-all="1">Expandir todas</button> <button type="button" class="btn btn-sm" data-act-all="0">Recolher todas</button></span></div><div id="ft-list"></div>`
        : empty('Nenhuma feature entregue ainda', 'Ao marcar uma demanda como Entregue, a feature ganha um número (FT-001…) e aparece aqui com a documentação e os pedidos que a originaram.');
      if (!(st.features || []).length) return;
      st.ftOpen = st.ftOpen || new Set();
      const fclips = f => { const fl = (st.ffiles || []).filter(x => x.feature_id === f.id); return fl.length ? fl.map(x => `<a href="api/spot/ffiles/${x.id}/download" target="_blank" rel="noopener" title="${esc(x.file_name)}">📎 ${esc(x.file_name.length > 34 ? x.file_name.slice(0, 32) + '…' : x.file_name)}</a>`).join(' &nbsp; ') : ''; };
      const draw = () => {
        const q = (st.featQ || '').trim().toLowerCase();
        const list = (st.features || []).filter(f => (ff === '*' || mk(f) === ff) && (!q || [fmtNo(f.number), f.name, f.module, f.documentation, ...rows.filter(r => r.feature_id === f.id).flatMap(r => [r.title, r.requester, r.ticket_no, r.solution])].some(v => String(v || '').toLowerCase().includes(q))));
        document.getElementById('ft-list').innerHTML = list.length ? list.map(f => {
          const reqs = rows.filter(r => r.feature_id === f.id), nf = (st.ffiles || []).filter(x => x.feature_id === f.id).length;
          return `<details class="ft-card" data-fid="${f.id}"${st.ftOpen.has(f.id) || q ? ' open' : ''}><summary><span class="badge b-dark">${fmtNo(f.number)}</span><b class="ft-name">${esc(f.name)}</b>${f.module ? `<span class="badge b-grey">${esc(f.module)}</span>` : ''}${hasDoc(f) ? (nf ? `<span class="small ft-meta">📎 ${nf}</span>` : '') : '<span class="badge b-orange">sem documentação</span>'}
            <span class="small ft-meta ft-when">${Number(f.effort_hours) > 0 ? hh(f.effort_hours) + ' · ' : ''}${f.request_count} pedido(s)${f.delivered_at ? ' · ' + fmt(String(f.delivered_at).slice(0, 10)) : ''}</span></summary>
            <div class="ft-body">${locked() ? '' : `<div class="ft-act"><button class="btn btn-sm" data-action="sp-edit-feature" data-id="${f.id}">Documentar</button>${isAdmin() ? ` <button class="btn btn-sm btn-danger" data-action="sp-del-feature" data-id="${f.id}">Excluir</button>` : ''}</div>`}
            ${ftEco(f, rows)}
            ${f.documentation ? `<div class="ft-doc"><b>O que foi feito</b><p>${esc(f.documentation)}</p></div>` : '<p class="hint">Ainda sem descrição do que foi feito.</p>'}${fclips(f) ? `<div class="small ft-files">${fclips(f)}</div>` : ''}
            ${reqs.length ? `<h4 class="ft-sub">Pedidos que originaram</h4>${reqs.map(r => `<div class="ft-req">${ticketCell(p, r)} <span class="small" style="display:inline">${esc(R_CHANNEL[r.channel])}${r.requester ? ' · ' + esc(r.requester) : ''}${r.validated_by ? ' · validado por ' + esc(r.validated_by) : ''}</span><div class="strong">${esc(r.title)}</div>${r.solution ? `<div class="small"><b>O que o TI fez:</b> ${esc(r.solution)}${r.assignee ? ' (' + esc(r.assignee) + ')' : ''}</div>` : ''}${clipsFor(r)}</div>`).join('')}` : ''}</div></details>`;
        }).join('') : empty('Nenhuma feature neste filtro', 'Escolha outro tipo de objeto, “Todos”, ou limpe a busca.');
        document.querySelectorAll('#ft-list details').forEach(d => d.addEventListener('toggle', () => { const i = Number(d.dataset.fid); if (d.open) st.ftOpen.add(i); else st.ftOpen.delete(i); }));
      };
      draw();
      document.getElementById('ft-q').addEventListener('input', e => { st.featQ = e.target.value; draw(); });
      host.querySelectorAll('[data-act-all]').forEach(b => b.addEventListener('click', () => { document.querySelectorAll('#ft-list details').forEach(d => { d.open = b.dataset.actAll === '1'; }); }));
    }
  }

  async function renderTab() {
    const host = document.getElementById('sp-body'), act = document.getElementById('sp-actions');
    if (!host) return;
    const b = (a, l, primary = true) => `<button class="btn ${primary ? 'btn-primary ' : ''}btn-sm" data-action="${a}">${l}</button>`;
    act.innerHTML = locked() ? '' : { resumo: '', horas: closedScope() ? b('sp-new-hour', '+ Novo apontamento') : b('sp-import', 'Importar relatório (HTML)', false) + b('sp-new-hour', '+ Lançar horas'), escopo: b('sp-new-file', '+ Anexar arquivo do escopo'), financeiro: b('sp-new-invoice', '+ Lançar nota'), demandas: b('sp-import-demand', 'Importar relatório (HTML)', false) + b('sp-new-demand', '+ Nova demanda'), acoes: b('sp-import-action', 'Importar relatório (HTML)', false) + b('sp-new-action', '+ Nova ação / pendência'), tradicional: b('sp-new-manual', '+ Novo relatório'), relatorios: b('sp-import-report', 'Importar relatório (HTML)', false) + b('sp-new-model', 'Gerar no modelo do Status Report', false) + b('sp-new-report', '✦ Gerar relatório') }[st.tab];
    const id = st.id;
    if (evoMode() && st.tab !== 'acoes') { act.innerHTML = locked() || (st.tab !== 'demandas' && st.tab !== 'resumo') ? '' : b('sp-new-req', '+ Nova demanda'); return renderEvoTab(host); }
    if (st.tab === 'resumo') {
      const s = st.data.summary;
      if (closedScope()) {
        const sc = st.data.scope;
        st.demands = await api('GET', `spot/${id}/demands`);
        const live = st.demands.filter(d => d.status !== 'CANCELADA');
        host.innerHTML = `${vigLine()}<h3 style="margin:0 0 8px;font-size:15px">Entrega do escopo</h3>${pct(sc.pct)}
          <p class="hint" style="margin:8px 0 16px">Cada demanda só conta como entregue quando existe um apontamento vinculado a ela (aba Apontamentos). Este projeto não controla horas.</p>
          ${live.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Demanda</th><th>Situação</th><th class="num">Apontamentos</th><th>Entrega</th></tr></thead><tbody>
          ${live.map(d => `<tr><td class="strong">${esc(d.name)}</td><td>${badge(D_STATUS, d.status)}</td><td class="num">${d.entries}</td>
            <td>${entryBadge(d)}${d.status === 'CONCLUIDA' && !Number(d.entries) ? '<span class="small late-txt">Concluída, mas sem apontamento</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`
          : empty('Nenhuma demanda cadastrada', 'Cadastre as demandas do escopo na aba Demandas.')}
          <p class="hint" style="margin-top:16px">${sc.files} arquivo(s) do escopo anexado(s) na aba “Escopo”.</p>`;
      } else
      host.innerHTML = `${vigLine()}${s.by_item.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Frente</th><th>Atividade</th><th class="num">Horas</th></tr></thead><tbody>
        ${s.by_item.map(i => `<tr><td>${esc(i.front || '—')}</td><td class="strong">${esc(i.label)}</td><td class="num">${h(i.hours)}</td></tr>`).join('')}</tbody></table></div>`
        : empty('Sem horas no período', 'Lance as horas consumidas na aba “Apontamentos de horas”.')}
        ${st.data.billing_note ? `<p class="hint" style="margin-top:16px"><b>Faturamento:</b> ${esc(st.data.billing_note)}</p>` : ''}`;
      const audit = await api('GET', `spot/${id}/audit`).catch(() => []);
      if (audit.length) {
        host.insertAdjacentHTML('beforeend', `<h3 style="margin:24px 0 8px;font-size:15px">Histórico de alterações após o encerramento</h3><div class="table-wrap"><table class="tbl"><thead><tr><th>Quando</th><th>Quem</th><th>Justificativa</th></tr></thead><tbody>
          ${audit.map(x => `<tr><td>${esc(String(x.created_at).slice(0, 16).replace('T', ' '))}</td><td>${esc(x.user_name)}</td><td class="strong">${esc(x.justification)}<span class="small">${esc(x.action)}</span></td></tr>`).join('')}</tbody></table></div>`);
      }
    } else if (st.tab === 'horas') {
      const v = vigRange(st.data);
      const from = st.from || v.s, to = st.to || v.e;
      st.hours = await api('GET', `spot/${id}/hours?from=${from}&to=${to || '2999-12-31'}`);
      const total = st.hours.reduce((a, x) => a + Number(x.hours), 0), cs = closedScope();
      const inp = 'min-height:36px;border:1px solid #cfcfcf;padding:0 8px';
      host.innerHTML = `${vigLine()}<div style="display:flex;gap:12px;align-items:center;margin-bottom:16px;flex-wrap:wrap"><label for="sp-f" class="hint">De</label>
        <input id="sp-f" type="date" value="${from}" min="${v.s}"${v.e ? ` max="${v.e}"` : ''} style="${inp}"><label for="sp-t" class="hint">Até</label>
        <input id="sp-t" type="date" value="${to}" min="${v.s}"${v.e ? ` max="${v.e}"` : ''} style="${inp}">
        <button class="btn btn-sm" data-action="sp-vig-all">Vigência completa</button><span class="hint">${st.hours.length} ${cs ? 'apontamento(s) · cada um entrega uma demanda' : `lançamento(s) · <b>${h(total)}</b>`}</span></div>
        ${st.hours.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Frente</th><th>Atividade</th><th>Demanda</th>${cs ? '' : '<th class="num">Horas</th>'}<th></th></tr></thead><tbody>
        ${st.hours.map(x => `<tr><td>${fmt(x.work_date)}</td><td>${esc(x.front || '—')}</td><td class="strong">${esc(x.activity)}</td><td>${esc(x.demand_name || '—')}</td>${cs ? '' : `<td class="num">${h(x.hours)}</td>`}${iconBtns('hour', x.id)}</tr>`).join('')}</tbody></table></div>`
        : cs ? empty('Nenhum apontamento neste filtro', 'Use “+ Novo apontamento” e vincule cada apontamento à demanda que ele entrega.') : empty('Nenhum lançamento neste filtro', 'Use “+ Lançar horas” para registrar o consumo (ex.: horas exportadas do Salesforce).')}`;
      const rangeChanged = () => {
        const f = document.getElementById('sp-f').value, t = document.getElementById('sp-t').value;
        if (f && t && f > t) { A().toast('A data inicial não pode ser depois da final.'); return; }
        st.from = f || null; st.to = t || null; renderTab();
      };
      document.getElementById('sp-f').addEventListener('change', rangeChanged);
      document.getElementById('sp-t').addEventListener('change', rangeChanged);
    } else if (st.tab === 'escopo') {
      st.files = await api('GET', `spot/${id}/files`);
      const fsz = n => n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
      host.innerHTML = `${vigLine()}${st.data.description ? `<p class="scope-text" style="margin-bottom:16px">${esc(st.data.description)}</p>` : ''}
        <p class="hint" style="margin:0 0 12px">Arquivos do escopo (PDF, proposta, contrato…) guardados no banco somente para registro.</p>
        ${st.files.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Arquivo</th><th>Tamanho</th><th>Enviado por</th><th></th></tr></thead><tbody>
        ${st.files.map(f => `<tr><td class="strong">${esc(f.title)}<span class="small">${esc(f.file_name)}${f.description ? ' · ' + esc(f.description) : ''}</span></td><td>${fsz(f.size)}</td>
          <td>${esc(f.uploaded_by)}<span class="small">${esc(String(f.uploaded_at).slice(0, 16).replace('T', ' '))}</span></td>
          <td class="acts"><a class="btn btn-sm" href="api/spot/files/${f.id}/download" target="_blank" rel="noopener">Abrir</a>${locked() ? '' : `<button class="icon-btn del" title="Excluir" aria-label="Excluir arquivo" data-action="sp-del-file" data-id="${f.id}">${ic('trash')}</button>`}</td></tr>`).join('')}</tbody></table></div>`
        : empty('Nenhum arquivo do escopo', 'Use “+ Anexar arquivo do escopo” para guardar o PDF ou o arquivo do projeto.')}`;
    } else if (st.tab === 'financeiro') {
      st.invoices = await api('GET', `spot/${id}/invoices`);
      const f = st.data.finance;
      host.innerHTML = `${financeCards(f)}<p class="hint" style="margin:16px 0 12px">Notas fiscais do escopo fechado. Notas canceladas não entram no total faturado.</p>
        ${st.invoices.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Nota</th><th>Emissão</th><th>Vencimento</th><th class="num">Valor</th><th>Situação</th><th>Arquivo</th><th></th></tr></thead><tbody>
        ${st.invoices.map(n => `<tr><td class="strong">${esc(n.number)}${n.description ? `<span class="small">${esc(n.description)}</span>` : ''}</td><td>${fmt(n.issue_date)}</td><td>${n.due_date ? fmt(n.due_date) : '—'}</td>
          <td class="num strong">${brl(n.amount)}</td><td>${badge(I_STATUS, n.status)}</td>
          <td>${n.file_name ? `<a class="btn btn-sm" href="api/spot/invoices/${n.id}/file" target="_blank" rel="noopener" title="${esc(n.file_name)}">Abrir</a>` : '—'}</td>${iconBtns('invoice', n.id)}</tr>`).join('')}</tbody></table></div>`
        : empty('Nenhuma nota lançada', 'Use “+ Lançar nota” para registrar a nota fiscal e anexar o PDF.')}`;
    } else if (st.tab === 'demandas') {
      st.demands = await api('GET', `spot/${id}/demands`);
      host.innerHTML = vigLine() + (st.demands.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Demanda</th><th>Situação</th><th>Próximo passo</th>${closedScope() ? '<th class="num">Apontamentos</th><th>Entrega</th>' : '<th class="num">Aprovado</th><th class="num">Realizado</th>'}<th></th></tr></thead><tbody>
        ${st.demands.map(d => `<tr><td class="strong">${esc(d.name)}${d.notes ? `<span class="small">${esc(d.notes)}</span>` : ''}</td><td>${badge(D_STATUS, d.status)}</td><td>${esc(d.next_step || '—')}</td>
          ${closedScope() ? `<td class="num">${d.entries}</td><td>${entryBadge(d)}</td>` : `<td class="num">${Number(d.approved_hours) > 0 ? h(d.approved_hours) : '—'}</td>
          <td class="num ${Number(d.approved_hours) > 0 && Number(d.hours_total) > Number(d.approved_hours) ? 'late-txt' : ''}">${h(d.hours_total)}</td>`}${iconBtns('demand', d.id)}</tr>`).join('')}</tbody></table></div>`
        : empty('Nenhuma demanda', closedScope() ? 'Cadastre as demandas do escopo e acompanhe a entrega de cada uma.' : 'Cadastre as demandas (com horas aprovadas) para comparar realizado × aprovado.'));
    } else if (st.tab === 'acoes') {
      st.actions = await api('GET', `spot/${id}/actions`);
      host.innerHTML = vigLine() + (st.actions.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Tipo</th><th>Descrição</th><th>Responsável</th><th>Situação</th><th></th></tr></thead><tbody>
        ${st.actions.map(a => `<tr><td>${KIND[a.kind]}</td><td class="strong">${esc(a.description)}${a.note ? `<span class="small">${esc(a.note)}</span>` : ''}</td><td>${esc(a.responsible || '—')}</td><td>${badge(A_STATUS, a.status)}</td>${iconBtns('action', a.id)}</tr>`).join('')}</tbody></table></div>`
        : empty('Nada registrado', 'Registre as ações do último comitê e as pendências (da Momesso ou do cliente).'));
    } else if (st.tab === 'tradicional') {
      st.reports = await api('GET', `spot/${id}/reports?kind=manual`);
      host.innerHTML = `${vigLine()}<p class="hint" style="margin:0 0 12px">Relatório preenchido por você na tela, sem IA, no mesmo formato do Status Report da Fábrica. Abra, edite, imprima ou envie por e-mail.</p>
        ${st.reports.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Relatório</th><th>Referência</th><th>Criado por</th><th>Envio</th><th></th></tr></thead><tbody>
        ${st.reports.map(r => `<tr class="click" data-action="sp-open-report" data-id="${r.id}"><td class="strong">${esc(r.title)}</td><td>${fmt(r.ref_date)}</td>
          <td>${esc(r.created_by)}<span class="small">${esc(String(r.created_at).slice(0, 16).replace('T', ' '))}</span></td>
          <td>${r.sent_at ? `<span class="badge b-green">Enviado</span><span class="small">${fmt(String(r.sent_at).slice(0, 10))}</span>` : '<span class="badge b-grey">Não enviado</span>'}</td>
          <td class="acts"><button class="icon-btn" title="Editar" aria-label="Editar relatório" data-action="sp-edit-manual" data-id="${r.id}">${ic('edit')}</button><button class="icon-btn del" title="Excluir" aria-label="Excluir relatório" data-action="sp-del-report" data-id="${r.id}">${ic('trash')}</button></td></tr>`).join('')}</tbody></table></div>`
        : empty('Nenhum relatório tradicional', 'Clique em “+ Novo relatório”: a tela já vem com os dados do projeto e você completa o restante.')}`;
    } else {
      st.reports = await api('GET', `spot/${id}/reports`);
      const ai = await api('GET', 'ai-status').catch(() => ({ connected: false }));
      host.innerHTML = `${vigLine()}${ai.connected ? '' : '<p class="hint late-txt" style="margin-bottom:16px">Nenhuma IA está em uso. Um administrador precisa conectar uma em “Configurações IA Agent”.</p>'}
        ${st.reports.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Relatório</th><th>Referência</th><th>Gerado por</th><th>Envio</th><th></th></tr></thead><tbody>
        ${st.reports.map(r => `<tr class="click" data-action="sp-open-report" data-id="${r.id}"><td class="strong">${esc(r.title)}</td><td>${fmt(r.ref_date)}</td>
          <td>${esc(r.created_by)}<span class="small">${esc(String(r.created_at).slice(0, 16).replace('T', ' '))}</span></td>
          <td>${r.sent_at ? `<span class="badge b-green">Enviado</span><span class="small">${fmt(String(r.sent_at).slice(0, 10))}</span>` : '<span class="badge b-grey">Não enviado</span>'}</td>
          <td class="acts"><button class="icon-btn del" title="Excluir" aria-label="Excluir relatório" data-action="sp-del-report" data-id="${r.id}">${ic('trash')}</button></td></tr>`).join('')}</tbody></table></div>`
        : empty('Nenhum relatório ainda', 'Clique em “Gerar relatório”: o sistema calcula os números e a IA escreve o texto de acompanhamento.')}`;
    }
  }

  // ------------------------------------------------------------------ formulários
  /** Cópia de um contrato recorrente: leva só o cabeçalho; início, final e observação ficam em branco, situação volta a Ativo. */
  async function copyTemplate(fromId) {
    const o = await api('GET', 'spot/' + fromId);
    if (!o.recurring) throw new Error('Só é possível copiar projetos do tipo contrato recorrente.');
    return { name: o.name, client: o.client, provider: o.provider, description: '', hours_model: o.hours_model, contracted_hours: o.contracted_hours, partner_hour_rate: o.partner_hour_rate, partner_overage_rate: o.partner_overage_rate,
      start_date: '', end_date: '', recurring: true, closed_scope: false, status: 'ATIVO', participants: o.participants, recipients: o.recipients, billing_note: '' };
  }

  function projectForm(id, copyFrom) {
    return (async () => {
      const p = id ? await api('GET', 'spot/' + id) : copyFrom ? await copyTemplate(copyFrom) : { name: '', client: '', provider: '', description: '', hours_model: 'MENSAL', contracted_hours: '', start_date: todayIso(), end_date: '', recurring: listTab === 'CONTRATO', closed_scope: listTab === 'ESCOPO', kind: listTab === 'EVOL' ? 'EVOL_SF' : 'PADRAO', ticket_url: '', status: 'ATIVO', participants: '', recipients: '', billing_note: '' };
      A().openDialog(id ? 'Editar projeto spot' : copyFrom ? 'Copiar projeto spot' : 'Novo projeto spot', `
        ${Logo.field('S', copyFrom ? {} : p)}
        <div class="field full"><label for="sk">Tipo do projeto</label><select id="sk" name="kind">${opts(P_KIND, p.kind || 'PADRAO')}</select><small class="fhint" id="sk-h"></small></div>
        <div class="field full"><label for="sn">Nome</label><input id="sn" name="name" maxlength="160" value="${esc(p.name)}" required></div>
        <div class="field"><label for="sc">Cliente</label><input id="sc" name="client" maxlength="160" value="${esc(p.client)}"></div>
        <div class="field"><label for="sp">Fornecedor / equipe</label><input id="sp" name="provider" maxlength="160" value="${esc(p.provider)}"></div>
        <div data-std class="field"><label for="sm">Modelo de horas</label><select id="sm" name="hours_model">${opts(MODEL, p.hours_model)}</select></div>
        <div data-std class="field"><label for="sh">Horas fixadas</label><input id="sh" name="contracted_hours" type="number" min="0" step="0.5" value="${p.contracted_hours}" required></div>
        <div data-std class="field" id="pr-f"><label for="phr">Hora desenvolvimento parceiro (R$/h) <span class="opt">(valor hora/homem negociado)</span></label>${SA.moneyInput('phr', 'partner_hour_rate', p.partner_hour_rate || '')}<small class="fhint">Valor da hora/homem negociado para o trabalho <b>dentro da franquia</b>. Franquia em R$ = horas fixadas × este valor. <b>Informe o valor sem impostos.</b></small></div>
        <div data-std class="field" id="po-f"><label for="pho">Hora excedente desenvolvimento parceiro (R$/h) <span class="opt">(valor hora/homem negociado)</span></label>${SA.moneyInput('pho', 'partner_overage_rate', p.partner_overage_rate || '')}<small class="fhint" id="pho-h">Valor da hora/homem negociado para o que passar da franquia. <b>Fatura excedente = horas consumidas acima das horas fixadas × este valor.</b> <b>Informe o valor sem impostos.</b></small></div>
        <div data-std class="field" id="sv-f"><label for="sv">Valor do projeto (R$)</label>${SA.moneyInput('sv', 'project_value', p.project_value || '')}</div>
        <div class="field" id="er-f"><label for="er">Valor da hora do time externo (R$/h) <span class="opt" id="er-h">(${extName(p.kind || 'EVOL_SF')})</span></label>${SA.moneyInput('er', 'external_rate', Number(p.external_rate) ? p.external_rate : '')}<small class="fhint">Usado para calcular quanto deixamos de gastar: horas estimadas pela Beecloud × este valor.</small></div>
        <div class="field"><label for="sd">Início</label><input id="sd" name="start_date" type="date" value="${p.start_date}" required></div>
        <div class="field"><label for="se">Data final <span class="opt">(opcional)</span></label><input id="se" name="end_date" type="date" value="${p.end_date || ''}"></div>
        <div class="field"><label for="ss">Situação</label><select id="ss" name="status">${opts(S_STATUS, p.status)}</select></div>
        <div data-std class="field full"><label class="check"><input type="checkbox" name="closed_scope" ${p.closed_scope ? 'checked' : ''}> <b>Escopo fechado</b> — não controla horas; controla só o escopo, o que foi feito e entregue (demandas e apontamentos) e guarda o arquivo do escopo.</label></div>
        <div data-std class="field full"><label class="check"><input type="checkbox" name="recurring" ${p.recurring ? 'checked' : ''}> <b>Contrato recorrente</b> — repete a cada período (ex.: franquia mensal). O cadastro continua o mesmo; muda só o que é registrado nas demandas.</label></div>
        <div class="field full"><label for="spa">Participantes do comitê</label><input id="spa" name="participants" maxlength="1000" value="${esc(p.participants)}" placeholder="Nomes separados por vírgula"></div>
        <div class="field full"><label for="sr">Destinatários dos relatórios (e-mails)</label><input id="sr" name="recipients" maxlength="1000" value="${esc(p.recipients)}" placeholder="gestor1@empresa.com, gestor2@empresa.com"></div>
        <div class="field full"><label for="sb">Observação de faturamento</label><input id="sb" name="billing_note" maxlength="1000" value="${esc(p.billing_note)}" placeholder="Ex.: excedentes de agosto serão faturados à parte"></div>
        <div class="field full"><label for="sx">Descrição</label><textarea id="sx" name="description" maxlength="2000">${esc(p.description)}</textarea></div>
        ${copyFrom ? '<p class="hint full"><b>Cópia do contrato anterior.</b> Informe o início e a data final do novo período. Demandas, horas, ações e relatórios não são copiados.</p>' : ''}
        <p data-std class="hint full">Franquia mensal: o consumo conta do dia 1º do mês de referência até a data. Pacote: conta desde o início do projeto.</p>`,
        async d => { const evo = d.kind !== 'PADRAO'; const cs = !evo && !!d.closed_scope; const s = await api(id ? 'PUT' : 'POST', id ? 'spot/' + id : 'spot', { ...d, kind: d.kind || 'PADRAO', closed_scope: cs, project_value: cs ? d.project_value : 0, partner_hour_rate: cs ? 0 : d.partner_hour_rate, partner_overage_rate: cs ? 0 : d.partner_overage_rate, recurring: cs ? false : !!d.recurring, hours_model: cs ? 'PACOTE' : d.hours_model, contracted_hours: cs ? 0 : d.contracted_hours, end_date: d.end_date || null }); const lf = document.querySelector('#dlg form'); if (Logo.has(lf)) await Logo.apply('S', s.id, lf, await logoSender(s.id)); A().toast('Projeto spot salvo.'); if (!id) location.hash = '#/spot/' + s.id; });
      // tipo do projeto: escopo fechado não controla horas; contrato e escopo fechado são excludentes
      const f = document.querySelector('#dlg form'), cs = f.elements.closed_scope, rc = f.elements.recurring;
      Logo.bind(f);
      const kd = f.elements.kind;
      const evoSync = () => {
        const evo = kd.value !== 'PADRAO';
        document.getElementById('sk-h').textContent = evo ? 'Reúne os pedidos que chegam por e-mail ou chamado TIFlux, o que o TI fez e a feature entregue. Não controla horas.' : '';
        f.querySelectorAll('[data-std]').forEach(e => { e.style.display = evo ? 'none' : ''; });
        document.getElementById('er-f').style.display = evo ? '' : 'none'; f.elements.external_rate.disabled = !evo;
        document.getElementById('er-h').textContent = '(' + extName(kd.value) + ')';
        if (evo) { cs.checked = false; rc.checked = false; }
        for (const n of ['hours_model', 'contracted_hours', 'partner_hour_rate', 'partner_overage_rate', 'project_value']) { f.elements[n].disabled = evo || f.elements[n].disabled; }
        if (!evo) sync();
      };
      const sync = () => {
        for (const n of ['hours_model', 'contracted_hours']) { f.elements[n].disabled = cs.checked; f.elements[n].required = !cs.checked && n === 'contracted_hours'; }
        if (cs.checked) rc.checked = false;
        rc.disabled = cs.checked;
        f.elements.partner_hour_rate.disabled = cs.checked; f.elements.partner_overage_rate.disabled = cs.checked;
        f.elements.project_value.disabled = !cs.checked; f.elements.project_value.required = cs.checked;
        document.getElementById('sv-f').style.display = cs.checked ? '' : 'none';
        const sim = () => {
          const v = SA.moneyValue(f.elements.partner_overage_rate.value), hint = document.getElementById('pho-h');
          if (hint && v > 0) hint.innerHTML = `Valor da hora/homem negociado para o que passar da franquia. <b>Fatura excedente = horas consumidas acima das horas fixadas × este valor.</b> Exemplo: 10 h excedentes = ${brl(v * 10)} (sem impostos). <b>Informe o valor sem impostos.</b>`;
        };
        f.elements.partner_overage_rate.addEventListener('input', sim); sim();
        document.getElementById('pr-f').style.display = cs.checked ? 'none' : ''; document.getElementById('po-f').style.display = cs.checked ? 'none' : '';
      };
      cs.addEventListener('change', sync);
      sync();
      kd.addEventListener('change', evoSync);
      evoSync();
    })();
  }

  async function hourForm(id) {
    const demands = await api('GET', `spot/${st.id}/demands`);
    const x = id ? st.hours.find(r => r.id === id) : { work_date: clampDate(todayIso(), st.data), front: '', activity: '', demand_id: '', hours: '' };
    A().openDialog(id ? (closedScope() ? 'Editar apontamento' : 'Editar lançamento') : (closedScope() ? 'Novo apontamento' : 'Lançar horas'), `
      <div class="field"><label for="hd">Data</label><input id="hd" name="work_date" type="date" value="${x.work_date}" min="${st.data.start_date}"${st.data.end_date ? ` max="${st.data.end_date}"` : ''} required></div>
      ${closedScope() ? '' : `<div class="field"><label for="hh">Horas</label><input id="hh" name="hours" type="number" min="0.1" step="0.1" value="${x.hours}" required></div>`}
      <div class="field"><label for="hf">Frente</label><input id="hf" name="front" maxlength="80" value="${esc(x.front)}" placeholder="Ex.: Suporte, Chatbot"></div>
      <div class="field${closedScope() ? ' full' : ''}"><label for="hm">${closedScope() ? 'Qual demanda este apontamento entrega?' : 'Demanda'}</label><select id="hm" name="demand_id"${closedScope() ? ' required' : ''}><option value="">${closedScope() ? '— escolha a demanda —' : '— nenhuma —'}</option>${demands.filter(d => !closedScope() || d.status !== 'CANCELADA').map(d => `<option value="${d.id}"${d.id === x.demand_id ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
      <div class="field full"><label for="ha">Atividade</label><input id="ha" name="activity" maxlength="300" value="${esc(x.activity)}" required></div>`,
      async d => { await api(id ? 'PUT' : 'POST', id ? 'spot/hours/' + id : `spot/${st.id}/hours`, d); A().toast(closedScope() ? 'Apontamento salvo.' : 'Horas salvas.'); });
  }

  function demandForm(id) {
    const x = id ? st.demands.find(r => r.id === id) : { name: '', status: 'EM_ANALISE', next_step: '', approved_hours: '', notes: '' };
    A().openDialog(id ? 'Editar demanda' : 'Nova demanda', `
      <div class="field full"><label for="dn">Demanda</label><input id="dn" name="name" maxlength="200" value="${esc(x.name)}" required></div>
      <div class="field"><label for="ds">Situação</label><select id="ds" name="status">${opts(D_STATUS, x.status)}</select></div>
      ${closedScope() ? '' : `<div class="field"><label for="dh">Horas aprovadas</label><input id="dh" name="approved_hours" type="number" min="0" step="0.5" value="${Number(x.approved_hours) > 0 ? x.approved_hours : ''}" placeholder="Opcional"></div>`}
      <div class="field full"><label for="dp">Próximo passo</label><input id="dp" name="next_step" maxlength="500" value="${esc(x.next_step)}"></div>
      <div class="field full"><label for="do">Observações</label><textarea id="do" name="notes" maxlength="1000">${esc(x.notes)}</textarea></div>`,
      async d => { await api(id ? 'PUT' : 'POST', id ? 'spot/demands/' + id : `spot/${st.id}/demands`, d); A().toast('Demanda salva.'); });
  }

  async function uploadHeaders(files) {
    const h0 = { 'X-Requested-With': 'SysAttack', 'Content-Type': 'application/octet-stream' };
    if (files.length && closedIds.has(st.id)) { // projeto encerrado: justificativa obrigatória
      const why = await askJustification('Alterar projeto encerrado');
      if (!why) throw new Error('Alteração cancelada.');
      h0['X-Justification'] = encodeURIComponent(why);
    }
    const big = files.find(f => f.size > 25 * 1024 * 1024);
    if (big) throw new Error(`“${big.name}” é maior que 25 MB.`);
    return h0;
  }
  async function uploadAll(path, files, h0) {
    const failed = [];
    for (const file of files) {
      try {
        const r = await fetch(path, { method: 'POST', credentials: 'same-origin', body: file, headers: { ...h0, 'X-File-Name': encodeURIComponent(file.name) } });
        if (r.status === 401) { location.replace('login.html'); return failed; }
        if (!r.ok) { const j = await r.json().catch(() => null); failed.push(`${file.name}: ${(j && j.error) || 'falha no envio'}`); }
      } catch (e) { failed.push(`${file.name}: falha no envio`); }
    }
    return failed;
  }
  const FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.eml,.msg,.doc,.docx,.xls,.xlsx,.csv,.zip';
  const fileList = (id, items, attr) => `<ul id="${id}" class="small" style="list-style:none;margin:0 0 8px;padding:0">${items.map(f => `<li style="display:flex;gap:8px;align-items:center;padding:3px 0"><a href="api/spot/${attr === 'rf' ? 'rfiles' : 'ffiles'}/${f.id}/download" target="_blank" rel="noopener">📎 ${esc(f.file_name)}</a><span>${Math.max(1, Math.round(f.size / 1024))} KB</span><button type="button" class="btn btn-sm" data-${attr}-del="${f.id}">Remover</button></li>`).join('')}</ul>`;
  function bindFileDel(id, attr, path) {
    const ul = document.getElementById(id);
    if (ul) ul.addEventListener('click', async e => {
      const b = e.target.closest(`[data-${attr}-del]`);
      if (!b || !confirm('Remover este anexo?')) return;
      try { await api('DELETE', path + b.getAttribute(`data-${attr}-del`)); b.closest('li').remove(); } catch (ex) { alert(ex.message); }
    });
  }

  function requestForm(id) {
    const x = id ? st.requests.find(r => r.id === id) : { channel: 'TIFLUX', ticket_no: '', requester: '', received_at: todayIso(), title: '', description: '', status: 'TRIAGEM', assignee: '', solution: '', delivered_at: '', feature_id: null };
    const feats = st.features || [], nextNo = Math.max(Number((st.data.evo || {}).next_feature) || 0, feats.reduce((m, f) => Math.max(m, f.number), 0) + 1);
    A().openDialog(id ? 'Editar demanda' : 'Nova demanda', `
      <div class="field"><label for="rc">Canal</label><select id="rc" name="channel">${opts(R_CHANNEL, x.channel)}</select></div>
      <div class="field" id="rn-f"><label for="rn">Nº do chamado TIFlux <span class="opt">(opcional)</span></label><input id="rn" name="ticket_no" maxlength="40" value="${esc(x.ticket_no)}"></div>
      <div class="field"><label for="rr">Solicitante</label><input id="rr" name="requester" maxlength="160" value="${esc(x.requester)}" placeholder="Nome · área"></div>
      <div class="field"><label for="rd">Recebido em</label><input id="rd" name="received_at" type="date" value="${String(x.received_at).slice(0, 10)}" required></div>
      <div class="field full"><label for="rt">Pedido (título)</label><input id="rt" name="title" maxlength="200" value="${esc(x.title)}" required></div>
      <div class="field full"><label for="rx">O que foi pedido</label><textarea id="rx" name="description" maxlength="2000">${esc(x.description)}</textarea></div>
      <div class="field"><label for="rs">Situação</label><select id="rs" name="status">${opts(R_STATUS, x.status)}</select></div>
      <div class="field"><label for="ra">Responsável do TI <span class="opt" id="ra-req" hidden>(obrigatório ao entregar)</span></label><input id="ra" name="assignee" maxlength="120" value="${esc(x.assignee)}"></div>
      <div class="field" id="es-f"><label for="re2">Estimativa ${extName(st.data.kind)} (h) <span class="opt" id="es-req" hidden>(obrigatório)</span></label><input id="re2" name="estimate_hours" type="number" min="0" step="0.25" value="${Number(x.estimate_hours) > 0 ? x.estimate_hours : ''}" placeholder="Ex.: 16"><small class="fhint" id="es-h"></small></div>
      <div class="field full" id="vb-f"><label for="rv">Validado por <span class="opt">(e-mails; separe vários com ;)</span></label><input id="rv" name="validated_by" maxlength="1000" value="${esc(x.validated_by || '')}" placeholder="maria@empresa.com; joao@empresa.com"></div>
      <div class="field full" id="ro-f"><label for="ro">O que o TI fez para resolver <span class="opt">(obrigatório)</span></label><textarea id="ro" name="solution" maxlength="2000">${esc(x.solution)}</textarea></div>
      <div class="field full"><label for="rfl">Anexos do pedido <span class="opt">(prints, corpo do e-mail, chamado do TIFlux)</span></label>
        ${fileList('rf-files', (st.rfiles || []).filter(f => f.request_id === id), 'rf')}
        <input id="rfl" name="files" type="file" multiple accept="${FILE_ACCEPT}">
        <small class="fhint">PDF, imagens, texto, e-mail salvo (.eml, .msg), Word, Excel ou ZIP; até 25 MB cada.</small></div>
      <div class="field full" id="ft-box" style="border:2px solid var(--orange);background:#fff7f1;padding:16px;display:grid;gap:8px">
        <b style="color:var(--orange);font-size:15px">✔ Feature entregue</b>
        <div><label for="ffs">Feature</label><select id="ffs" name="feature_id"><option value="">+ Nova feature (gerar número)</option>${feats.map(f => `<option value="${f.id}"${f.id === x.feature_id ? ' selected' : ''}>${fmtNo(f.number)} · ${esc(f.name)}</option>`).join('')}</select>
          <small class="fhint">Pedidos parecidos podem entrar na mesma feature.</small></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div><label for="ffn">Nome da feature</label><input id="ffn" name="feature_name" maxlength="200" placeholder="Ex.: Regra de desconto máximo"></div>
          <div><label for="ffm">Módulo / objeto</label><input id="ffm" name="feature_module" maxlength="80" placeholder="${st.data.kind === 'EVOL_PT' ? 'Ex.: Faturamento · MATA410' : 'Ex.: Oportunidade'}"></div></div>
        <div><label for="ffe">Esforço do time interno (h) <span class="opt">(obrigatório ao entregar)</span></label><input id="ffe" name="feature_effort" type="number" min="0" step="0.25" placeholder="Horas que o nosso time levou"></div>
        <div><label for="ffd">O que foi feito (documentação)</label><textarea id="ffd" name="feature_doc" maxlength="4000" placeholder="Descreva a solução entregue, configurações, regras e como testar."></textarea></div>
        <div><label for="ffl">Anexos da documentação</label><div id="ff-list"></div><input id="ffl" name="ffiles" type="file" multiple accept="${FILE_ACCEPT}"></div>
        <div id="ff-no" style="font-weight:700"></div></div>
      <div class="field"><label for="re">Entregue em</label><input id="re" name="delivered_at" type="date" value="${x.delivered_at ? String(x.delivered_at).slice(0, 10) : ''}"></div>`,
      async d => {
        const f = document.querySelector('#dlg form');
        if (d.status === 'ENTREGUE') { // entrega só com tudo documentado
          if (!String(d.solution || '').trim()) throw new Error('Informe o que o TI fez para resolver.');
          if (!String(d.assignee || '').trim()) throw new Error('Informe o responsável do TI.');
          if (!d.feature_id && !String(d.feature_name || '').trim()) throw new Error('Informe o nome da feature entregue.');
          if (!(Number(d.feature_effort) > 0)) throw new Error('Informe o esforço (horas) do time interno na feature.');
        }
        if (d.status === 'ESTIMADO' && !(Number(d.estimate_hours) > 0)) throw new Error(`Informe a estimativa d${extName(st.data.kind) === 'Beecloud' ? 'a' : 'o'} ${extName(st.data.kind)} (horas).`);
        const files = [...f.elements.files.files], ffiles = d.status === 'ENTREGUE' ? [...f.elements.ffiles.files] : [];
        const h0 = await uploadHeaders(files.concat(ffiles));
        const { files: _a, ffiles: _b, ...body } = d;
        const delivered = d.status === 'ENTREGUE';
        const wasNew = delivered && !d.feature_id;
        const saved = await api(id ? 'PUT' : 'POST', id ? 'spot/requests/' + id : `spot/${st.id}/requests`, { ...body, feature_id: d.feature_id ? Number(d.feature_id) : null, delivered_at: d.delivered_at || null });
        let failed = await uploadAll(`api/spot/requests/${saved.id}/files`, files, h0);
        if (delivered && saved.feature_id && ffiles.length) failed = failed.concat(await uploadAll(`api/spot/features/${saved.feature_id}/files`, ffiles, h0));
        A().toast(delivered && saved.feature_no ? (wasNew ? `Entregue: feature ${fmtNo(saved.feature_no)} gerada.` : `Entregue na feature ${fmtNo(saved.feature_no)}.`) : failed.length ? 'Demanda salva, mas nem todos os anexos foram enviados.' : 'Demanda salva.');
        if (failed.length) alert('Anexos não enviados:\n' + failed.join('\n') + '\n\nAbra a demanda e anexe de novo.');
      });
    bindFileDel('rf-files', 'rf', 'spot/rfiles/');
    const f = document.querySelector('#dlg form'), ch = f.elements.channel, tk = f.elements.ticket_no;
    const chSync = () => { const mail = ch.value === 'EMAIL'; document.getElementById('rn-f').style.display = mail ? 'none' : ''; if (mail) tk.value = ''; };
    ch.addEventListener('change', chSync); chSync();
    // caixinha da feature: aparece ao marcar Entregue; escolher uma feature existente preenche e trava o nome
    const box = document.getElementById('ft-box'), stt = f.elements.status, fs = f.elements.feature_id, fn = f.elements.feature_name, fm = f.elements.feature_module, fd = f.elements.feature_doc, fe = f.elements.feature_effort, es = f.elements.estimate_hours;
    let prevEx = false;
    const fsync = () => {
      const ex = feats.find(z => String(z.id) === fs.value);
      fn.disabled = !!ex;
      if (ex) { fn.value = ex.name; fm.value = ex.module || ''; fd.value = ex.documentation || ''; fe.value = Number(ex.effort_hours) > 0 ? ex.effort_hours : ''; prevEx = true; } else if (prevEx) { fn.value = ''; fm.value = ''; fd.value = ''; fe.value = ''; prevEx = false; }
      document.getElementById('ff-no').textContent = ex ? `Feature ${fmtNo(ex.number)}` : `Ao salvar será gerado o número ${fmtNo(nextNo)}`;
      document.getElementById('ff-list').innerHTML = ex ? fileList('ff-files', (st.ffiles || []).filter(z => z.feature_id === ex.id), 'ff') : '';
      bindFileDel('ff-files', 'ff', 'spot/ffiles/');
    };
    const rate = Number(st.data.external_rate) || 0;
    const esync = () => { const v = stt.value, show = ['ESTIMADO', 'EM_DESENVOLVIMENTO', 'EM_HOMOLOGACAO', 'ENTREGUE'].includes(v); document.getElementById('es-f').style.display = show ? '' : 'none'; document.getElementById('es-req').hidden = v !== 'ESTIMADO'; const n = Number(es.value); document.getElementById('es-h').textContent = n > 0 && rate > 0 ? `${brl(n * rate)} se fosse feito pelo time externo.` : ''; };
    es.addEventListener('input', esync); stt.addEventListener('change', esync);
    const bsync = () => { esync(); const on = stt.value === 'ENTREGUE'; box.style.display = on ? 'grid' : 'none'; document.getElementById('ro-f').style.display = on ? '' : 'none'; document.getElementById('vb-f').style.display = on || stt.value === 'EM_HOMOLOGACAO' ? '' : 'none'; document.getElementById('ra-req').hidden = !on; if (on) fsync(); };
    fs.addEventListener('change', fsync); stt.addEventListener('change', bsync); bsync();
  }

  function featureForm(id) {
    const f = st.features.find(z => z.id === id);
    A().openDialog(`Documentar ${fmtNo(f.number)}`, `
      <div class="field"><label for="fn1">Nome da feature</label><input id="fn1" name="name" maxlength="200" value="${esc(f.name)}" required></div>
      <div class="field"><label for="fm1">Módulo / objeto</label><input id="fm1" name="module" maxlength="80" value="${esc(f.module || '')}"></div>
      <div class="field"><label for="fe1">Esforço do time interno (h)</label><input id="fe1" name="effort_hours" type="number" min="0" step="0.25" value="${Number(f.effort_hours) > 0 ? f.effort_hours : ''}"></div>
      <div class="field full"><label for="fd1">O que foi feito (documentação)</label><textarea id="fd1" name="documentation" maxlength="4000">${esc(f.documentation || '')}</textarea></div>
      <div class="field full"><label for="fl1">Anexos da documentação</label>${fileList('ff-files', (st.ffiles || []).filter(z => z.feature_id === id), 'ff')}<input id="fl1" name="ffiles" type="file" multiple accept="${FILE_ACCEPT}"><small class="fhint">PDF, imagens, texto, Word, Excel ou ZIP; até 25 MB cada.</small></div>`,
      async d => {
        const files = [...document.querySelector('#dlg form').elements.ffiles.files];
        const h0 = await uploadHeaders(files);
        const { ffiles: _x, ...body } = d;
        await api('PUT', 'spot/features/' + id, body);
        const failed = await uploadAll(`api/spot/features/${id}/files`, files, h0);
        A().toast(failed.length ? 'Feature salva, mas nem todos os anexos foram enviados.' : 'Feature salva.');
        if (failed.length) alert('Anexos não enviados:\n' + failed.join('\n'));
      });
    bindFileDel('ff-files', 'ff', 'spot/ffiles/');
  }

  function actionForm(id) {
    const x = id ? st.actions.find(r => r.id === id) : { kind: 'ACAO', description: '', responsible: '', status: 'PENDENTE', note: '' };
    A().openDialog(id ? 'Editar item' : 'Nova ação / pendência', `
      <div class="field"><label for="ak">Tipo</label><select id="ak" name="kind">${opts(KIND, x.kind)}</select></div>
      <div class="field"><label for="as">Situação</label><select id="as" name="status">${opts(A_STATUS, x.status)}</select></div>
      <div class="field full"><label for="ad">Descrição</label><input id="ad" name="description" maxlength="500" value="${esc(x.description)}" required></div>
      <div class="field full"><label for="ar">Responsável</label><input id="ar" name="responsible" maxlength="120" value="${esc(x.responsible)}"></div>
      <div class="field full"><label for="an">Observação</label><input id="an" name="note" maxlength="500" value="${esc(x.note)}"></div>`,
      async d => { await api(id ? 'PUT' : 'POST', id ? 'spot/actions/' + id : `spot/${st.id}/actions`, d); A().toast('Item salvo.'); });
  }

  function reportForm() {
    const p = st.data;
    const f = A().openDialog('Gerar relatório com IA', `
      <div class="field"><label for="rd">Data de referência</label><input id="rd" name="ref_date" type="date" min="${p.start_date}" max="${p.end_date && p.end_date < todayIso() ? p.end_date : todayIso()}" value="${clampDate(todayIso(), p)}" required></div>
      <div class="field"><label for="rt">Título</label><input id="rt" name="title" maxlength="200" value="Status Report · ${esc(p.name)}"></div>
      <div class="field full"><label for="ri">Instruções adicionais (opcional)</label><textarea id="ri" name="instructions" maxlength="600" placeholder="Ex.: destaque o atraso do Chatbot; tom mais direto."></textarea></div>
      <p class="hint full">Os números são calculados pelo SysAttack; a IA escreve apenas o texto. A geração leva alguns segundos.</p>`,
      async d => {
        const r = await api('POST', `spot/${st.id}/reports/generate`, d);
        A().toast('Relatório gerado.');
        setTimeout(() => openReport(r.id), 300);
      }, 'Gerar');
    return f;
  }

  /** Relatório no mesmo modelo dos Status Reports importados, montado com os dados do projeto (IA opcional para o texto). */
  async function modelForm() {
    const p = st.data, ai = await api('GET', 'ai-status').catch(() => ({ connected: false }));
    A().openDialog('Gerar no modelo do Status Report', `
      <div class="field"><label for="mrd">Data de referência</label><input id="mrd" name="ref_date" type="date" min="${p.start_date}" max="${p.end_date && p.end_date < todayIso() ? p.end_date : todayIso()}" value="${clampDate(todayIso(), p)}" required></div>
      <div class="field"><label for="mrt">Título</label><input id="mrt" name="title" maxlength="200" value="Status Report · ${esc(p.name)}"></div>
      <div class="field full"><label for="mru">Texto</label><select id="mru" name="use_ai"><option value="">Só com os dados do sistema (sem IA)</option>${ai.connected ? '<option value="1">Destaques e resumos escritos pela IA</option>' : ''}</select></div>
      <p class="hint full">Usa o mesmo layout do Status Report importado: cartões, consumo de horas, demandas, ações e pendências. Os números vêm do SysAttack.${ai.connected ? '' : ' Sem IA conectada, o texto de destaque é montado só com os números.'}</p>`,
      async d => {
        const r = await api('POST', `spot/${st.id}/reports/generate`, { ref_date: d.ref_date, title: d.title, layout: 'modelo', use_ai: d.use_ai === '1' });
        A().toast('Relatório gerado.');
        setTimeout(() => openReport(r.id), 300);
      }, 'Gerar');
  }

  async function openReport(id) {
    const r = await api('GET', 'spot/reports/' + id);
    const dlg = document.getElementById('dlg');
    dlg.className = 'wide';
    dlg.innerHTML = `<div class="dlg-head"><h2>${esc(r.title)}</h2><button class="icon-btn" data-action="close" aria-label="Fechar">${ic('x')}</button></div><div class="dlg-body">
      <iframe class="preview" id="sp-frame" src="api/spot/reports/${r.id}/html" title="${esc(r.title)}" style="height:60vh"></iframe>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap">
        ${r.model === 'importado' ? '' : r.model === 'evolutivo' ? `<button class="btn btn-sm" data-action="sp-edit-evo" data-id="${r.id}">Editar relatório</button>` : r.model === 'manual' ? `<button class="btn btn-sm" data-action="sp-edit-manual" data-id="${r.id}">Editar relatório</button>` : `<button class="btn btn-sm" data-action="sp-edit-report" data-id="${r.id}">Editar texto</button>`}
        <button class="btn btn-sm" data-action="sp-print-report">Imprimir / salvar PDF</button>
        <button class="btn btn-sm btn-primary" data-action="sp-send-report" data-id="${r.id}">Enviar por e-mail</button></div></div>`;
    dlg.showModal();
  }

  async function editReport(id) {
    const r = await api('GET', 'spot/reports/' + id), n = r.narrative;
    A().openDialog('Editar texto do relatório', `
      <div class="field full"><label for="et">Título</label><input id="et" name="title" maxlength="200" value="${esc(r.title)}" required></div>
      <div class="field full"><label for="ed">Destaques</label><textarea id="ed" name="destaques" maxlength="800">${esc(n.destaques)}</textarea></div>
      <div class="field full"><label for="ea">Alertas (um por linha)</label><textarea id="ea" name="alertas">${esc((n.alertas || []).join('\n'))}</textarea></div>
      <div class="field full"><label for="eo">Observação sobre as horas</label><textarea id="eo" name="observacao_horas" maxlength="600">${esc(n.observacao_horas)}</textarea></div>
      <div class="field full"><label for="ee">Mensagem de abertura do e-mail</label><textarea id="ee" name="email_mensagem" maxlength="1500">${esc(n.email_mensagem)}</textarea></div>
      ${(r.demands || []).map(d => `<div class="field full"><label>${esc(d.name)}</label><input data-dem="${d.id}" maxlength="300" value="${esc(((n.demandas || []).find(x => x.id === d.id) || {}).resumo || '')}" placeholder="Resumo desta demanda"></div>`).join('')}`,
      async d => {
        const dem = [...document.querySelectorAll('#dlg [data-dem]')].filter(i => i.value.trim()).map(i => ({ id: Number(i.dataset.dem), resumo: i.value }));
        const narrative = { destaques: d.destaques, alertas: d.alertas.split('\n').map(s => s.trim()).filter(Boolean), demandas: dem, observacao_horas: d.observacao_horas, email_mensagem: d.email_mensagem };
        await api('PUT', 'spot/reports/' + id, { title: d.title, narrative });
        A().toast('Texto atualizado.');
        setTimeout(() => openReport(id), 300);
      });
  }

  /** Edita o HTML do relatório do projeto evolutivo direto no preview (como um editor de texto simples). */
  async function evoReportEditor(id) {
    const r = await api('GET', 'spot/reports/' + id);
    const dlg = document.getElementById('dlg');
    const tool = (c, l, t) => `<button type="button" class="btn btn-sm" data-ex="${c}" title="${t}">${l}</button>`;
    A().openDialog('Editar relatório', `
      <div class="field full"><label for="ert">Título</label><input id="ert" name="titulo" maxlength="200" value="${esc(r.title)}" required></div>
      <div class="full" style="display:flex;gap:8px;flex-wrap:wrap">${tool('bold', '<b>N</b>', 'Negrito')}${tool('italic', '<i>I</i>', 'Itálico')}${tool('underline', '<u>S</u>', 'Sublinhado')}${tool('insertUnorderedList', '• Lista', 'Lista')}${tool('removeFormat', 'Limpar formatação', 'Remove a formatação do trecho selecionado')}</div>
      <p class="hint full" style="margin:0">Clique no texto do relatório para ajustar. As cores e a estrutura (tabelas, títulos) são mantidas.</p>
      <iframe id="er-frame" class="preview full" title="Editor do relatório" style="height:52vh;width:100%;border:1px solid var(--line,#ddd)"></iframe>`,
      async d => {
        const body = document.getElementById('er-frame').contentDocument.getElementById('rb');
        await api('PUT', 'spot/reports/' + id, { title: d.titulo, html: body.innerHTML });
        A().toast('Relatório salvo.');
      });
    dlg.className = 'wide';
    const fr = document.getElementById('er-frame');
    fr.addEventListener('load', () => { fr.contentDocument.getElementById('rb').contentEditable = 'true'; });
    fr.srcdoc = evoReportDoc(r.title, r.data.html, EVO_LOGO);
    dlg.querySelectorAll('[data-ex]').forEach(b => b.addEventListener('click', () => { fr.contentWindow.focus(); fr.contentDocument.execCommand(b.dataset.ex, false, null); }));
  }

  async function sendReport(id) {
    const r = await api('GET', 'spot/reports/' + id);
    A().openDialog('Enviar relatório por e-mail', `
      <div class="field full"><label for="to">Para</label><input id="to" name="to" maxlength="1000" value="${esc(String(st.data.recipients || '').split(/\s*[,;]\s*/).filter(Boolean).join('; '))}" placeholder="email1@empresa.com; email2@empresa.com" required></div>
      <div class="field full"><label for="cc">CC (cópia)</label><input id="cc" name="cc" maxlength="1000" placeholder="Opcional. Separe vários e-mails com ponto e vírgula (;)"></div>
      <div class="field full"><label for="bcc">CCO (cópia oculta)</label><input id="bcc" name="bcc" maxlength="1000" placeholder="Opcional. Os demais destinatários não veem estes endereços"></div>
      <p class="hint full">Separe vários e-mails com ponto e vírgula (;). O relatório vai no corpo do e-mail. Requer SMTP configurado (veja o README).</p>`,
      async d => {
        const res = await api('POST', `spot/reports/${id}/send`, d);
        A().toast(res.delivered ? 'E-mail enviado para ' + res.to : 'Modo de teste (smtp.dev): e-mail não enviado de fato.');
      }, 'Enviar');
  }


  // ------------------------------------------------------------------ importação do Status Report (HTML da Fábrica)
  /** Extrai o literal de array `s.<nome>=[...]` do script do relatório (sem eval: só JSON.parse). */
  function literalText(src, name) {
    const m = new RegExp('\\bs\\.' + name + '\\s*=\\s*(?:P\\(\\s*)?\\[').exec(src); // aceita `[...]` e `P([...],"a","b")`
    if (!m) return '';
    const start = m.index + m[0].length - 1;
    let depth = 0, inStr = false;
    for (let i = start; i < src.length; i++) {
      const c = src[i];
      if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '[') depth++;
      else if (c === ']' && --depth === 0) return src.slice(start, i + 1);
    }
    return '';
  }
  function literalArray(src, name) {
    try { const v = JSON.parse(literalText(src, name)); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  /** Texto de um campo do relatório: `s.chave="..."` (conteúdo) ou o padrão `chave:"..."` do cabeçalho HD. */
  function strProp(src, key) {
    const q = '"((?:[^"\\\\]|\\\\.)*)"';
    const m = new RegExp('\\bs\\.' + key + '\\s*=\\s*' + q).exec(src) || new RegExp('[{,]\\s*' + key + '\\s*:\\s*' + q).exec(src);
    if (!m) return '';
    try { return JSON.parse('"' + m[1] + '"'); } catch (e) { return m[1]; }
  }
  const num = v => { const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  function demandStatus(text, fallback) {
    const t = norm(text);
    if (t.includes('homologacao')) return 'EM_HOMOLOGACAO';
    if (t.includes('aprovacao prevista') || t.includes('investigacao') || t.includes('estimativa')) return 'EM_ANALISE';
    if (t.includes('aprovad')) return 'APROVADO';
    if (t.includes('aguarda') || t.includes('licenca')) return 'EM_ESPERA';
    return fallback;
  }

  /** Status das ações (inclui os rótulos dos modelos novos do relatório) -> situação do SysAttack. */
  const ACT_ST = { 'Concluído': 'CONCLUIDO', 'Em produção': 'CONCLUIDO', Definido: 'CONCLUIDO', Aprovado: 'CONCLUIDO', Validado: 'CONCLUIDO', Assinada: 'CONCLUIDO',
    Parcial: 'PARCIAL', 'Em andamento': 'PARCIAL', Confirmado: 'PARCIAL', Agendado: 'PARCIAL', Salesforce: 'PARCIAL', Apresentar: 'PARCIAL',
    'A confirmar': 'A_CONFIRMAR', Pendente: 'PENDENTE', Bloqueado: 'PENDENTE', Aguardando: 'PENDENTE', 'Aguardando Momesso': 'PENDENTE' };

  /** KPIs `{n:"…", l:"…" | LB[i], c:"g"}` (chaves sem aspas: não é JSON, por isso regex). */
  function parseKpis(src) {
    const lb = (() => { const m = /\bvar LB\s*=\s*(\[[^\]]*\])/.exec(src); try { return JSON.parse(m[1]); } catch (e) { return []; } })();
    const ns = [...literalText(src, 'kpis').matchAll(/n:\s*"([^"]*)"\s*,\s*l:\s*(?:LB\[(\d+)\]|"([^"]*)")(?:\s*,\s*c:\s*"([a-z])")?/g)];
    return ns.map(k => ({ n: k[1], l: k[3] != null ? k[3] : (lb[Number(k[2])] || ''), c: k[4] || '' }));
  }

  /**
   * Horas escritas no texto, no formato “… (atividade 2h, outra 0,5h e mais uma 5h)”: só aceita o parêntese inteiro
   * nesse formato, com 2 ou mais itens. O que vem antes dá a data (“até 09/12”) e o total (“8,5h usadas”).
   */
  function hoursFromText(texts, year) {
    const out = [], seen = new Set();
    let date = '', total = null;
    const item = /\s*(?:,\s*|e\s+)?(.+?)\s+(\d+(?:,\d+)?)\s*h\b\s*/y;
    texts.forEach(txt => {
      for (const m of String(txt || '').matchAll(/([^()]*)\(([^()]+)\)/g)) {
        const inner = m[2], got = [];
        item.lastIndex = 0;
        let ok = true;
        while (item.lastIndex < inner.length) {
          const r = item.exec(inner);
          if (!r || !r[1].trim() || /[;:]/.test(r[1])) { ok = false; break; }
          got.push({ activity: r[1].trim().replace(/^e\s+/, ''), hours: num(r[2]) });
        }
        if (!ok || got.length < 2) continue;
        const pre = m[1], d = /até (\d{1,2})\/(\d{1,2})/.exec(pre), t = /(\d+(?:,\d+)?)\s*h\s+(?:usad|consumid|apontad)/i.exec(pre);
        if (d && !date) date = `${year}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
        if (t) total = (total || 0) + num(t[1]);
        got.forEach(g => { const k = norm(g.activity) + '|' + g.hours; if (!seen.has(k)) { seen.add(k); out.push({ ...g, front: '', demand: '' }); } });
      }
    });
    if (!out.length) { const l = hoursFromList(texts, year); if (l.hours.length) return l; }
    return { hours: out, date, total };
  }

  /**
   * Horas em lista no texto: “31h usadas até 17/12, com saldo de 24h de 55h: deploy de Projetos 12h; ajustes na homologação de
   * Projetos 4,5h e de Serviços e Peças 3,5h; gestão 0,5h”. Só vale se as linhas somarem o total informado (“31h usadas”).
   */
  function hoursFromList(texts, year) {
    for (const txt of texts) {
      const m = /^\s*(\d+(?:,\d+)?)\s*h\s+(?:usad|consumid|apontad)([^:]*):\s*(.+)$/i.exec(String(txt || ''));
      if (!m) continue;
      const total = num(m[1]), until = /até (\d{1,2})\/(\d{1,2})/.exec(m[2]), got = [];
      for (const piece of m[3].split(';')) {
        const p = piece.replace(/\([^)]*\)/g, ' '), re = /(\d+(?:,\d+)?)\s*h\b/g;
        let pos = 0, x, prev = null;
        while ((x = re.exec(p))) {
          let d = p.slice(pos, x.index).trim().replace(/^(?:,|e)\s+/, '').trim();
          pos = x.index + x[0].length;
          if (!d) continue;
          if (/^de\s/.test(d) && prev) { const i = prev.lastIndexOf(' de '); if (i > 0) d = prev.slice(0, i) + ' ' + d; }
          prev = d;
          got.push({ activity: d.charAt(0).toUpperCase() + d.slice(1), hours: num(x[1]), front: '', demand: d.charAt(0).toUpperCase() + d.slice(1) });
        }
      }
      if (got.length >= 2 && Math.abs(got.reduce((a, g) => a + g.hours, 0) - total) < 0.01)
        return { hours: got, total, list: true, date: until ? `${year}-${until[2].padStart(2, '0')}-${until[1].padStart(2, '0')}` : '' };
    }
    return { hours: [], date: '', total: null };
  }

  /**
   * Modelo genérico (sem a tabela de consumo): cada <section> do arquivo com uma lista `s.<id>` vira uma seção,
   * na ordem do arquivo, com o título do <h2 data-k>, caixa vermelha quando a seção é `.r` e lado a lado quando está em `.g2`.
   */
  function parseGeneric(src, meta) {
    const doc = new DOMParser().parseFromString(src, 'text/html'); // só lê a estrutura: scripts de DOMParser não rodam
    const year = (/(\d{2})\/(\d{2})\/(\d{4})/.exec(meta) || [])[3] || String(new Date().getFullYear());
    const refDate = (/(\d{2})\/(\d{2})\/(\d{4})/.exec(meta) || []).slice(1).reverse().join('-');
    const sections = [], texts = [strProp(src, 'destaques')];
    let acoesRaw = [], hAcoes = '';
    doc.querySelectorAll('section').forEach(sec => {
      const el = sec.id ? sec : sec.querySelector('[id]');
      if (!el || el.id === 'kpis' || !/^\w+$/.test(el.id)) return;
      const hk = sec.querySelector('h2[data-k],h3[data-k]');
      const title = hk ? strProp(src, hk.dataset.k) : '';
      const red = sec.classList.contains('r'), col2 = !!sec.closest('.g2');
      const raw = literalArray(src, el.id);
      if (el.id === 'crono') { // cronograma: período x duas frentes (com situação), em vez de lista tema/detalhe
        const rows = raw.filter(Array.isArray).map(r => ({ p: String(r[0] ?? ''), sa: String(r[1] ?? ''), ta: String(r[2] ?? ''), sb: String(r[3] ?? ''), tb: String(r[4] ?? ''), full: !!Number(r[5]) })).filter(r => r.p || r.ta || r.tb);
        if (rows.length) sections.push({ kind: 'crono', title, red, col2: false, items: [], rows, colA: strProp(src, 'colA'), colB: strProp(src, 'colB'), note: strProp(src, 'notaCrono') });
        return;
      }
      if (el.id === 'acoes') { acoesRaw = raw; hAcoes = title; sections.push({ kind: 'acoes', title, red, col2, items: [] }); return; }
      const items = raw.map(r => Array.isArray(r) ? { t: String(r[0] ?? ''), d: String(r[1] ?? '') } : { t: String(r.t ?? ''), d: String(r.d ?? '') }).filter(r => r.t || r.d);
      if (!items.length) return;
      items.forEach(r => texts.push(r.d));
      sections.push({ kind: 'list', title, red, col2, items });
    });
    let tableHours = [], title0 = '', meta0 = '';
    if (!sections.length) ({ acoesRaw, hAcoes, tableHours, title0, meta0 } = staticSections(doc, sections, texts));
    if (!sections.length) throw new Error('Não reconheci o conteúdo deste arquivo. Use o HTML do Status Report da Fábrica.');
    meta = meta || meta0;
    const y2 = (/(\d{2})\/(\d{2})\/(\d{4})/.exec(meta) || [])[3] || year;
    const ref2 = refDate || (/(\d{2})\/(\d{2})\/(\d{4})/.exec(meta) || []).slice(1).reverse().join('-');
    const fromText = tableHours.length ? { hours: [], date: '', total: null } : hoursFromText(texts, y2);
    const date = fromText.date || ref2 || todayIso();
    // tabela de horas no HTML: cada linha é um apontamento e o grupo “Demanda: atividade” vira a demanda (como no modelo novo)
    const groupOf = t => { const m = /^([^:]{3,80}):\s*\S/.exec(t); return (m ? m[1] : String(t).replace(/\s*\([^)]*\)\s*$/, '')).trim(); };
    const hours = tableHours.length ? tableHours.map(r => ({ activity: r.t, hours: num(r.d), front: /:/.test(r.t) ? groupOf(r.t) : '', demand: groupOf(r.t) })) : fromText.hours;
    const demands = [];
    if (tableHours.length || fromText.list) {
      const seen = new Map();
      hours.forEach(x => { const e = seen.get(x.demand) || { n: 0, h: 0 }; e.n++; e.h += x.hours; seen.set(x.demand, e); });
      seen.forEach((e, name) => demands.push({ name, next_step: `${String(e.h.toFixed(1)).replace('.', ',')}h apontadas no mês (${e.n} lançamento${e.n > 1 ? 's' : ''})`, status: demandStatus(name, 'EM_ANDAMENTO'), approved: 0, notes: '' }));
    }
    const actions = [
      ...acoesRaw.map(r => ({ kind: 'ACAO', description: r[0], responsible: r[1], status: ACT_ST[r[2]] || 'PENDENTE', note: r[3] || '' })),
      ...sections.filter(s => s.red && s.kind === 'list').flatMap(s => s.items.map(r => ({ kind: 'PENDENCIA', description: (r.t + (r.d ? ': ' + r.d : '')).slice(0, 500), responsible: 'Momesso', status: 'PENDENTE', note: '' })))];
    const full = { ref_date: ref2 || date, kpis: parseKpis(src), consumo: [], chat: [], andamento: [], previsao: [], defs: [], decisoes: [],
      acoes: acoesRaw.map(r => ({ a: r[0], r: r[1], s: r[2], t: r[3] || '' })), sections, hAcoes };
    ['titulo', 'meta', 'destaques', 'rodape'].forEach(k => { full[k] = strProp(src, k); });
    full.titulo = full.titulo || title0;
    full.meta = full.meta || meta0;
    const total = tableHours.length ? null : fromText.total;
    return { date, hours, hoursFromText: !tableHours.length, demands, actions, full, reportTotal: total };
  }

  /**
   * HTML estático (sem os dados no script): cada <h2> seguido de uma lista ou tabela vira uma seção.
   * Tabela “Ação/Responsável/Status” = ações; tabela de duas colunas com “Horas” = consumo; demais = lista.
   */
  function staticSections(doc, sections, texts) {
    const txt = el => (el ? el.textContent : '').replace(/\s+/g, ' ').trim();
    const h1 = doc.querySelector('h1');
    const p1 = h1 && h1.nextElementSibling && h1.nextElementSibling.tagName === 'P' ? h1.nextElementSibling : null;
    let acoesRaw = [], hAcoes = '', tableHours = [];
    doc.querySelectorAll('h2').forEach(h => {
      const title = txt(h);
      let n = h.nextElementSibling;
      while (n && !/^(UL|OL|TABLE|DIV)$/.test(n.tagName)) n = n.nextElementSibling;
      if (!n) return;
      const list = /^(UL|OL)$/.test(n.tagName) ? n : n.tagName === 'TABLE' ? n : n.querySelector('table,ul,ol');
      if (!list) return;
      const red = /pend[eê]ncia|defini[cç][aã]o|definições/i.test(title);
      if (list.tagName === 'TABLE') {
        const rows = [...list.querySelectorAll('tr')];
        const head = rows.length ? [...rows[0].querySelectorAll('th,td')].map(c => norm(txt(c))) : [];
        const body = rows.slice(1).map(tr => [...tr.querySelectorAll('td')].map(txt)).filter(c => c.length);
        if (head.includes('acao') && head.includes('status')) {
          // célula de status pode ser “<span class=pílula>Status</span> observação”
          acoesRaw = rows.slice(1).map(tr => [...tr.querySelectorAll('td')]).filter(c => c.length).map(c => {
            const pill = c[2] && c[2].querySelector('span'), st = pill ? txt(pill) : txt(c[2]);
            const note = pill ? txt(c[2]).slice(st.length).trim() : txt(c[3]);
            return [txt(c[0]), txt(c[1]), st, note];
          });
          hAcoes = title;
          sections.push({ kind: 'acoes', title, red, col2: false, items: [] });
        } else if (head.length === 2 && head[1] === 'horas') {
          const items = body.filter(c => c[0] && !/^total|^saldo/i.test(c[0]) && /\d/.test(c[1] || '')).map(c => ({ t: c[0], d: c[1] }));
          tableHours = tableHours.concat(items);
          if (items.length) sections.push({ kind: 'hours', title, red, col2: false, items, head: txt(rows[0].querySelector('th,td')) });
        } else {
          const items = body.map(c => ({ t: c[0] || '', d: c.slice(1).join(' · ') })).filter(r => r.t || r.d);
          if (items.length) sections.push({ kind: 'list', title, red, col2: false, items });
        }
        return;
      }
      const items = [...list.children].filter(li => li.tagName === 'LI').map(li => {
        const b = li.querySelector('b,strong'), full = txt(li);
        if (b && full.startsWith(txt(b))) return { t: txt(b).replace(/:\s*$/, ''), d: full.slice(txt(b).length).replace(/^\s*:?\s*/, '') };
        const m = /^([^:]{2,80}):\s*(.*)$/.exec(full);
        return m ? { t: m[1], d: m[2] } : { t: full, d: '' };
      }).filter(r => r.t || r.d);
      if (!items.length) return;
      items.forEach(r => texts.push(r.d));
      sections.push({ kind: 'list', title, red, col2: false, items });
    });
    return { acoesRaw, hAcoes, tableHours, title0: txt(h1), meta0: txt(p1) };
  }

  function parseReport(src) {
    const consumo = literalArray(src, 'consumo'), chat = literalArray(src, 'chat');
    const andamento = literalArray(src, 'andamento'), previsao = literalArray(src, 'previsao');
    const acoesRaw = literalArray(src, 'acoes'), defsRaw = literalArray(src, 'defs');
    const decisoes = literalArray(src, 'decisoes');
    if (!consumo.length) return parseGeneric(src, (/\bs\.meta\s*=\s*"([^"]*)"/.exec(src) || [])[1] || '');
    const meta = (/\bs\.meta\s*=\s*"([^"]*)"/.exec(src) || [])[1] || '';
    const year = (/(\d{2})\/(\d{2})\/(\d{4})/.exec(meta) || [])[3] || '2026';
    const until = /Consumido[^"]*\(até (\d{1,2})\/(\d{1,2})\)/.exec(src) || /Usadas? até (\d{1,2})\/(\d{1,2})/.exec(src);
    const date = until ? `${year}-${until[2].padStart(2, '0')}-${until[1].padStart(2, '0')}` : `${year}-10-31`;
    const kp = /n:"(\d+)h \/ (\d+)h"/.exec(src);
    const chatApproved = kp && kp[2] ? Number(kp[2]) : 0;
    const chatTotal = chat.reduce((a, r) => a + num(r[1]), 0);
    // “Chatbot (n alterações)” é a soma do detalhamento: troca a linha agregada pelas linhas detalhadas
    const hours = [];
    // modelo novo (sem “em andamento” nem detalhe do chatbot): cada linha de consumo é um apontamento e o grupo
    // “Demanda: atividade” vira a demanda; linha sem “:” é a própria demanda
    const novo = !andamento.length && !chat.length;
    const groupOf = t => { const m = /^([^:]{3,80}):\s*\S/.exec(t); return (m ? m[1] : String(t).replace(/\s*\([^)]*\)\s*$/, '')).trim(); };
    consumo.forEach(r => {
      const isChat = norm(r[0]).startsWith('chatbot') && chat.length && Math.abs(num(r[1]) - chatTotal) < 0.01;
      if (isChat) chat.forEach(c => hours.push({ activity: c[0], hours: num(c[1]), front: 'Chatbot', demand: 'Chatbot' }));
      else if (novo) { const g = groupOf(r[0]); hours.push({ activity: r[0], hours: num(r[1]), front: /:/.test(r[0]) ? g : '', demand: g }); }
      else hours.push({ activity: r[0], hours: num(r[1]), front: '', demand: '' });
    });
    const demands = [];
    if (novo) {
      const seen = new Map();
      hours.forEach(x => { const e = seen.get(x.demand) || { n: 0, h: 0 }; e.n++; e.h += x.hours; seen.set(x.demand, e); });
      seen.forEach((e, name) => demands.push({ name, next_step: `${String(e.h.toFixed(1)).replace('.', ',')}h apontadas no mês (${e.n} lançamento${e.n > 1 ? 's' : ''})`, status: demandStatus(name, 'EM_ANDAMENTO'), approved: 0, notes: '' }));
    }
    andamento.forEach(r => demands.push({ name: r[0], next_step: r[1], status: demandStatus(r[0] + ' ' + r[1], 'EM_ANDAMENTO'), approved: r[0] === 'Chatbot' ? chatApproved : 0, notes: '' }));
    previsao.forEach(r => {
      const hrs = /^(\d+(?:,\d+)?)h\b/.exec(r[1]);
      demands.push({ name: r[0], next_step: r[1], status: demandStatus(r[1], 'EM_ANALISE'), approved: 0, notes: 'Previsão para o próximo mês' + (hrs ? ` (estimativa ${hrs[1]}h)` : '') });
    });
    // vincula horas a demandas pelo nome quando não foi vinculado de forma explícita
    hours.forEach(x => {
      if (x.demand) return;
      const a = norm(x.activity);
      const d = demands.find(d => { const n = norm(d.name); return n.length >= 6 && (a === n || a.startsWith(n)); });
      if (d) x.demand = d.name;
    });
    const total = (/s\.kpis\s*=[^;]*?n:"(\d+(?:,\d+)?)h"[^;]*?n:"(\d+(?:,\d+)?)h"/.exec(src) || [])[2];
    const kpis = parseKpis(src);
    const full = { ref_date: (/(\d{2})\/(\d{2})\/(\d{4})/.exec(meta) || []).slice(1).reverse().join('-') || date, kpis,
      consumo: consumo.map(r => ({ d: r[0], h: r[1] })), chat: chat.map(r => ({ d: r[0], h: r[1] })),
      acoes: acoesRaw.map(r => ({ a: r[0], r: r[1], s: r[2], t: r[3] || '' })),
      decisoes: decisoes.map(r => ({ t: r[0], d: r[1] })), andamento: andamento.map(r => ({ t: r[0], d: r[1] })), previsao: previsao.map(r => ({ t: r[0], d: r[1] })), defs: defsRaw.map(r => ({ t: r[0], d: r[1] })) };
    ['titulo', 'meta', 'destaques', 'hConsumo', 'hChat', 'hDec', 'hAcoes', 'hAnd', 'hPrev', 'hDefs', 'totLbl1', 'totLbl2', 'pillChat', 'notaChat', 'notaPrev', 'rodape'].forEach(k => { full[k] = strProp(src, k); });
    const actions = [
      ...acoesRaw.map(r => ({ kind: 'ACAO', description: r[0], responsible: r[1], status: ACT_ST[r[2]] || 'PENDENTE', note: r[3] || '' })),
      ...defsRaw.map(r => ({ kind: 'PENDENCIA', description: (r[0] + (r[1] ? ': ' + r[1] : '')).slice(0, 500), responsible: 'Momesso', status: 'PENDENTE', note: '' }))];
    return { date, hours, demands, actions, full, reportTotal: total ? num(total) : null };
  }

  function importDialog(rep, mode) {
    const isH = mode === 'horas';
    if (isH && !rep.hours.length) throw new Error('Este relatório não traz tabela de horas e não encontrei horas no texto (ex.: “(deploy 2h, testes 0,5h)”). Lance os apontamentos manualmente.');
    if (!isH && !rep.demands.length) throw new Error('Este relatório não traz a tabela de consumo por demanda, então não há demandas para importar. Cadastre-as na aba Demandas.');
    const dl = rep.demands.map((d, i) => `<tr><td><input type="checkbox" name="dc${i}" checked aria-label="Importar demanda"></td>
      <td class="strong">${esc(d.name)}<span class="small">${esc(d.next_step)}</span></td>
      <td><select name="ds${i}" aria-label="Situação">${opts(D_STATUS, d.status)}</select></td>
      <td class="num">${d.approved ? h(d.approved) : '—'}</td></tr>`).join('');
    const hl = rep.hours.map((x, i) => `<tr><td><input type="checkbox" name="hc${i}" checked aria-label="Importar lançamento"></td>
      <td class="strong">${esc(x.activity)}</td><td>${esc(x.front || '—')}</td><td>${esc(x.demand || '—')}</td><td class="num">${h(x.hours)}</td></tr>`).join('');
    const total = rep.hours.reduce((a, x) => a + x.hours, 0);
    const warn = rep.reportTotal != null && Math.abs(rep.reportTotal - total) > 0.01
      ? `<p class="hint late-txt full">Atenção: o consumo do relatório é ${h(rep.reportTotal)}, mas as linhas somam ${h(total)}. Confira antes de importar.</p>` : '';
    const body = isH ? `
      ${rep.hoursFromText ? '<p class="hint late-txt full">Este relatório não tem tabela de horas: as linhas abaixo foram lidas do texto. Confira atividade e horas antes de importar.</p>' : ''}
      <p class="hint full">Revise o que será lançado. Horas já lançadas (mesma data, atividade e valor) são ignoradas. As horas são ligadas às demandas já cadastradas quando o nome bate; por isso importe as demandas antes, na aba Demandas.</p>
      <div class="field"><label for="imp-d">Data dos lançamentos</label><input id="imp-d" name="date" type="date" value="${clampDate(rep.date, st.data)}" min="${st.data.start_date}"${st.data.end_date ? ` max="${st.data.end_date}"` : ''} required></div>
      <div class="field"><label>Total de horas</label><div class="strong" style="padding:8px 0">${h(total)}</div></div>${warn}
      <div class="full"><div class="table-wrap"><table class="tbl"><thead><tr><th></th><th>Atividade</th><th>Frente</th><th>Demanda</th><th class="num">Horas</th></tr></thead><tbody>${hl}</tbody></table></div></div>`
      : `
      <p class="hint full">Revise as demandas. As que já existem com o mesmo nome são atualizadas (situação, próximo passo e horas aprovadas); as demais são criadas.</p>
      <div class="full"><div class="table-wrap"><table class="tbl"><thead><tr><th></th><th>Demanda</th><th>Situação</th><th class="num">Aprovado</th></tr></thead><tbody>${dl}</tbody></table></div></div>`;
    const f = A().openDialog(isH ? 'Importar apontamentos do relatório' : 'Importar demandas do relatório', body, async d => {
      if (isH) {
        const hours = rep.hours.map((x, i) => d['hc' + i] ? { work_date: d.date, front: x.front, activity: x.activity, hours: x.hours, demand_name: x.demand } : null).filter(Boolean);
        if (!hours.length) throw new Error('Marque ao menos um lançamento.');
        const r = await api('POST', `spot/${st.id}/import`, { hours });
        st.from = null; st.to = null;
        A().toast(`Importado: ${r.hours_created} lançamento(s)` + (r.hours_skipped ? `; ${r.hours_skipped} já existia(m).` : '.'));
      } else {
        const demands = rep.demands.map((x, i) => d['dc' + i] ? { name: x.name, status: d['ds' + i], next_step: x.next_step.slice(0, 500), approved_hours: x.approved || 0, notes: x.notes } : null).filter(Boolean);
        if (!demands.length) throw new Error('Marque ao menos uma demanda.');
        const r = await api('POST', `spot/${st.id}/import`, { demands });
        A().toast(`Importado: ${r.demands_created} demanda(s) nova(s), ${r.demands_updated} atualizada(s).`);
      }
    }, 'Importar');
    document.getElementById('dlg').className = 'wide';
    return f;
  }

  function actionsDialog(rep) {
    const rows = rep.actions.map((a, i) => `<tr><td><input type="checkbox" name="ac${i}" checked aria-label="Importar item"></td>
      <td>${KIND[a.kind]}</td><td class="strong">${esc(a.description)}${a.note ? `<span class="small">${esc(a.note)}</span>` : ''}</td><td>${esc(a.responsible || '—')}</td>
      <td><select name="as${i}" aria-label="Situação">${opts(A_STATUS, a.status)}</select></td></tr>`).join('');
    if (!rep.actions.length) throw new Error('Não encontrei ações nem definições neste arquivo.');
    A().openDialog('Importar ações e pendências do relatório', `
      <p class="hint full">Revise os itens. As ações vêm da tabela de ações e as pendências das seções em destaque vermelho (ex.: “Definições necessárias” ou “Pendências com a Momesso”). Itens com a mesma descrição são atualizados; os demais são criados.</p>
      <div class="full"><div class="table-wrap"><table class="tbl"><thead><tr><th></th><th>Tipo</th><th>Descrição</th><th>Responsável</th><th>Situação</th></tr></thead><tbody>${rows}</tbody></table></div></div>`, async d => {
      const actions = rep.actions.map((a, i) => d['ac' + i] ? { ...a, status: d['as' + i] } : null).filter(Boolean);
      if (!actions.length) throw new Error('Marque ao menos um item.');
      const r = await api('POST', `spot/${st.id}/import`, { actions });
      A().toast(`Importado: ${r.actions_created} item(ns) novo(s), ${r.actions_updated} atualizado(s).`);
    }, 'Importar');
    document.getElementById('dlg').className = 'wide';
  }

  function reportDialog(rep) {
    const f = rep.full, count = (a, t) => `${a.length} ${t}`;
    A().openDialog('Importar relatório completo', `
      <p class="hint full">O relatório será salvo na lista, com o mesmo conteúdo e a mesma organização do arquivo, sem usar IA. Depois você pode abrir, imprimir ou enviar por e-mail.</p>
      <div class="field full"><label for="ir-t">Título</label><input id="ir-t" name="titulo" maxlength="200" value="${esc(f.titulo)}" required></div>
      <div class="field"><label for="ir-d">Data de referência</label><input id="ir-d" name="ref_date" type="date" value="${esc(clampDate(f.ref_date, st.data))}" min="${st.data.start_date}"${st.data.end_date ? ` max="${st.data.end_date}"` : ''} required></div>
      ${f.sections ? `<div class="field full"><label>O que importar (desmarque para retirar do relatório)</label>
        ${f.sections.map((s, i) => `<label style="display:flex;gap:8px;align-items:center;padding:4px 0"><input type="checkbox" name="sc${i}" checked> ${esc(s.title || 'Seção')} <span class="small">(${s.kind === 'acoes' ? f.acoes.length : s.kind === 'crono' ? s.rows.length : s.items.length} linhas)</span></label>`).join('')}</div>` : ''}
      <div class="field"><label>Conteúdo</label><div class="small" style="padding:8px 0">${esc(f.sections ? count(f.kpis, 'indicadores') : [count(f.kpis, 'indicadores'), count(f.consumo, 'linhas de consumo'), count(f.chat, 'alterações do chatbot'), count(f.decisoes, 'decisões'), count(f.acoes, 'ações'), count(f.andamento, 'em andamento'), count(f.previsao, 'previstas'), count(f.defs, 'definições')].join(' · '))}</div></div>
      <div class="field full"><label>Meta</label><div class="small">${esc(f.meta)}</div></div>`, async d => {
      const out = { ...f, titulo: d.titulo, ref_date: d.ref_date };
      if (f.sections) {
        out.sections = f.sections.filter((s, i) => d['sc' + i]);
        if (!out.sections.length) throw new Error('Marque ao menos uma seção.');
        if (!out.sections.some(s => s.kind === 'acoes')) out.acoes = [];
      }
      const r = await api('POST', `spot/${st.id}/reports/import`, out);
      A().toast('Relatório importado.');
      setTimeout(() => openReport(r.id), 300);
    }, 'Importar');
  }

  function pickReport(mode) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.html,.htm,text/html'; inp.id = 'sp-imp-file'; inp.hidden = true;
    document.body.appendChild(inp);
    inp.addEventListener('change', async () => {
      try {
        const f = inp.files[0];
        if (!f) return;
        if (f.size > 3 * 1024 * 1024) throw new Error('Arquivo grande demais para um relatório.');
        // arquivos salvos como Windows-1252 (acentos viram �) são relidos nessa codificação
        const buf = await f.arrayBuffer();
        let text = new TextDecoder('utf-8').decode(buf);
        if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);
        const rep = parseReport(text);
        if (mode === 'acoes') actionsDialog(rep); else if (mode === 'relatorio') reportDialog(rep); else importDialog(rep, mode);
      } catch (e) { A().toast(e.message); }
      inp.remove();
    });
    inp.click();
  }

  // ------------------------------------------------------------------ arquivo do escopo (somente registro)
  function fileForm() {
    A().openDialog('Anexar arquivo do escopo', `
      <div class="field full"><label for="ff">Arquivo (PDF, Word, Excel, imagem…)</label><input id="ff" name="file" type="file" required></div>
      <div class="field full"><label for="ft">Título (opcional)</label><input id="ft" name="title" maxlength="160" placeholder="Ex.: Proposta técnica v3"></div>
      <div class="field full"><label for="fd">Descrição (opcional)</label><input id="fd" name="description" maxlength="500"></div>
      <p class="hint full">O arquivo é guardado no banco de dados somente para registro (até 25 MB).</p>`, async d => {
      const file = d.file;
      if (!file || !file.name) throw new Error('Selecione um arquivo.');
      if (file.size > 25 * 1024 * 1024) throw new Error('O arquivo é maior que 25 MB.');
      const headers = { 'X-Requested-With': 'SysAttack', 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name),
        'X-Doc-Title': encodeURIComponent(d.title || ''), 'X-Doc-Description': encodeURIComponent(d.description || '') };
      if (closedIds.has(st.id)) { // projeto encerrado: justificativa obrigatória
        const why = await askJustification('Alterar projeto encerrado');
        if (!why) throw new Error('Alteração cancelada.');
        headers['X-Justification'] = encodeURIComponent(why);
      }
      const r = await fetch(`api/spot/${st.id}/files`, { method: 'POST', credentials: 'same-origin', body: file, headers });
      const data = await r.json().catch(() => null);
      if (r.status === 401) { location.replace('login.html'); return; }
      if (!r.ok) throw new Error((data && data.error) || 'Falha ao enviar o arquivo.');
      A().toast('Arquivo anexado.');
    }, 'Anexar');
  }

  // ------------------------------------------------------------------ nota fiscal (financeiro do escopo fechado)
  function invoiceForm(id) {
    const x = id ? st.invoices.find(r => r.id === id) : { number: '', issue_date: todayIso(), due_date: '', amount: '', status: 'EMITIDA', description: '', file_name: '' };
    A().openDialog(id ? 'Editar nota' : 'Lançar nota', `
      <div class="field"><label for="in">Número da nota</label><input id="in" name="number" maxlength="60" value="${esc(x.number)}" required></div>
      <div class="field"><label for="ia">Valor (R$)</label>${SA.moneyInput('ia', 'amount', x.amount, { required: true })}</div>
      <div class="field"><label for="ie">Emissão</label><input id="ie" name="issue_date" type="date" value="${x.issue_date}" required></div>
      <div class="field"><label for="iv">Vencimento <span class="opt">(opcional)</span></label><input id="iv" name="due_date" type="date" value="${x.due_date || ''}"></div>
      <div class="field"><label for="is">Situação</label><select id="is" name="status">${opts(Object.fromEntries(Object.entries(I_STATUS).map(([k, v]) => [k, v[0]])), x.status)}</select></div>
      <div class="field full"><label for="id">Descrição <span class="opt">(opcional)</span></label><input id="id" name="description" maxlength="500" value="${esc(x.description)}" placeholder="Ex.: 1ª parcela — kickoff"></div>
      <div class="field full"><label for="if">Arquivo da nota (PDF) <span class="opt">(opcional)</span></label><input id="if" name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.xml">${x.file_name ? `<span class="small">Atual: ${esc(x.file_name)}. Escolha outro para substituir.</span>` : ''}</div>
      <p class="hint full">O arquivo é guardado no banco de dados (até 25 MB).</p>`, async d => {
      const file = d.file;
      if (file && file.name && file.size > 25 * 1024 * 1024) throw new Error('O arquivo é maior que 25 MB.');
      const body = { number: d.number, amount: d.amount, issue_date: d.issue_date, due_date: d.due_date || null, status: d.status, description: d.description || '' };
      const n = await api(id ? 'PUT' : 'POST', id ? 'spot/invoices/' + id : `spot/${st.id}/invoices`, body);
      if (file && file.name) {
        const headers = { 'X-Requested-With': 'SysAttack', 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) };
        if (closedIds.has(st.id)) {
          const why = await askJustification('Alterar projeto encerrado');
          if (!why) throw new Error('A nota foi salva, mas o arquivo não foi anexado (cancelado).');
          headers['X-Justification'] = encodeURIComponent(why);
        }
        const r = await fetch(`api/spot/invoices/${n.id}/file`, { method: 'POST', credentials: 'same-origin', body: file, headers });
        const data = await r.json().catch(() => null);
        if (r.status === 401) { location.replace('login.html'); return; }
        if (!r.ok) throw new Error('A nota foi salva, mas o arquivo falhou: ' + ((data && data.error) || 'erro ao enviar.'));
      }
      A().toast('Nota salva.');
    });
  }

  // ------------------------------------------------------------------ relatório tradicional (escopo fechado, preenchido na tela, sem Claude)
  const MR_INV = ['Emitida', 'Paga', 'Cancelada'];
  const MR_LISTS = {
    kpis: { add: '+ Adicionar indicador', cols: [['n', 'Valor', 'mr-s'], ['l', 'Descrição', 'mr-w']] },
    info: { add: '+ Adicionar informação', cols: [['t', 'Campo', 'mr-m'], ['d', 'Valor', 'mr-w']] },
    fin: { add: '+ Adicionar indicador', cols: [['n', 'Valor', 'mr-s'], ['l', 'Descrição', 'mr-w']] },
    notas: { add: '+ Adicionar nota', cols: [['n', 'Nota', 'mr-m'], ['e', 'Emissão', 'mr-s'], ['v', 'Vencimento', 'mr-s'], ['a', 'Valor', 'mr-m'], ['s', 'Situação', 'mr-s', MR_INV], ['d', 'Descrição', 'mr-w']] }
  };
  function mrRow(list, row) {
    return `<div class="mr-row mr-${list}">${MR_LISTS[list].cols.map(([f, ph, cls, opts]) => opts
      ? `<select class="${cls}" data-f="${f}" aria-label="${ph}">${opts.map(o => `<option${o === row[f] ? ' selected' : ''}>${o}</option>`).join('')}</select>`
      : `<input class="${cls}" data-f="${f}" maxlength="400" placeholder="${ph}" aria-label="${ph}" value="${esc(row[f] || '')}">`).join('')}<button type="button" class="icon-btn del" data-mr-rm title="Remover linha" aria-label="Remover linha">${ic('trash')}</button></div>`;
  }
  const mrList = (list, rows) => `<div class="mr-list" data-list="${list}">${rows.map(r => mrRow(list, r)).join('')}</div><button type="button" class="btn btn-sm mr-add" data-mr-add="${list}">${MR_LISTS[list].add}</button>`;
  function mrDemand(x) {
    return `<div class="mr-dem"><div class="mr-row"><input class="mr-w" data-f="d" maxlength="400" placeholder="Demanda" aria-label="Demanda" value="${esc(x.d || '')}">
      <input class="mr-m" data-f="s" maxlength="60" placeholder="Situação" aria-label="Situação" value="${esc(x.s || '')}"><input class="mr-m" data-f="e" maxlength="60" placeholder="Entrega" aria-label="Entrega" value="${esc(x.e || '')}">
      <button type="button" class="icon-btn del" data-mr-rm title="Remover demanda" aria-label="Remover demanda">${ic('trash')}</button></div>
      <textarea data-f="ap" maxlength="5000" rows="${Math.max(2, Math.min(7, String(x.ap || '').split('\n').length))}" placeholder="Apontamentos desta demanda (um por linha)" aria-label="Apontamentos">${esc(x.ap || '')}</textarea></div>`;
  }

  /** Dados iniciais de um relatório novo: tudo o que a visão do projeto, as demandas, os apontamentos e o financeiro já têm. */
  async function manualDefaults() {
    const p = st.data, sc = p.scope, f = p.finance, today = fmt(todayIso());
    const [dem, hrs, inv] = await Promise.all([api('GET', `spot/${st.id}/demands`), api('GET', `spot/${st.id}/hours?from=${p.start_date}&to=${p.end_date || '2999-12-31'}`), api('GET', `spot/${st.id}/invoices`)]);
    const vig = fmt(p.start_date) + (p.end_date ? ' a ' + fmt(p.end_date) : ' em diante');
    return {
      titulo: p.name,
      meta: [p.client, 'Escopo fechado', 'Vigência ' + vig, 'Emitido em ' + today].filter(Boolean).join(' · '), destaques: '', rodape: (p.provider ? p.provider + ' · ' : '') + 'Relatório do projeto de escopo fechado.',
      kpis: [['Demandas do escopo', sc.total], ['Entregues (com apontamento)', sc.delivered], ['Sem apontamento', sc.no_entry], ['Concluídas sem apontamento', sc.done_no_entry], ['Entregue do escopo', sc.pct + '%']].map(([l, n]) => ({ n: String(n), l })),
      info: [['Situação', S_STATUS[p.status][0]], ['Fornecedor / equipe', p.provider], ['Início', fmt(p.start_date)], ['Data final', p.end_date ? fmt(p.end_date) : '—'], ['Tipo', 'Escopo fechado'], ['Participantes do comitê', p.participants], ['Destinatários', p.recipients], ['Descrição', p.description]]
        .filter(x => x[1]).map(([t, d]) => ({ t, d: String(d) })),
      demandas: dem.filter(d => d.status !== 'CANCELADA').map(d => ({ d: d.name, s: D_STATUS[d.status][0], e: Number(d.entries) > 0 ? 'Entregue' : 'Sem apontamento',
        ap: hrs.filter(x => x.demand_id === d.id).sort((a, b) => a.work_date < b.work_date ? -1 : 1).map(x => `${fmt(x.work_date)} · ${x.activity}${x.front ? ' (' + x.front + ')' : ''}`).join('\n') })),
      fin: [['Valor Projeto (R$)', brl(f.project_value)], ['Faturado', brl(f.invoiced)], ['A faturar', brl(f.to_invoice)], ['Recebido', brl(f.paid)], ['Faturado do valor', f.pct_invoiced + '%']].map(([l, n]) => ({ n, l })),
      notas: inv.map(n => ({ n: n.number, e: fmt(n.issue_date), v: n.due_date ? fmt(n.due_date) : '', a: brl(n.amount), s: I_STATUS[n.status][0], d: n.description || '' }))
    };
  }

  async function manualForm(id) {
    let d, r = null;
    if (id) { r = await api('GET', 'spot/reports/' + id); d = r.data; } else d = await manualDefaults();
    const f = A().openDialog(id ? 'Editar relatório tradicional' : 'Novo relatório tradicional', `
      <div class="field full mr">
        <div class="mr-top">
          <div class="field"><label>Título (nome do projeto)</label><input data-k="titulo" maxlength="200" value="${esc(d.titulo)}"></div>
          ${id ? '<div></div>' : `<div class="field"><label>Data de referência</label><input data-ref type="date" min="${st.data.start_date}" max="${st.data.end_date && st.data.end_date < todayIso() ? st.data.end_date : todayIso()}" value="${clampDate(todayIso(), st.data)}"></div>`}
          <div class="field"><label>Subtítulo</label><input data-k="meta" maxlength="1000" value="${esc(d.meta)}"></div>
          <div class="field"><label>Destaques</label><input data-k="destaques" maxlength="1000" value="${esc(d.destaques)}" placeholder="Principais destaques do período"></div>
        </div>
        <div class="mr-tabs" role="tablist"><button type="button" class="mr-tab active" data-mr-tab="visao">Visão do projeto</button><button type="button" class="mr-tab" data-mr-tab="dem">Demandas e apontamentos</button><button type="button" class="mr-tab" data-mr-tab="fin">Financeiro</button></div>
        <div class="mr-pane" data-pane="visao"><p class="hint">Dados vindos do projeto. Ajuste o que quiser; linhas em branco não aparecem no relatório.</p>
          <section class="mr-card"><h4>Indicadores</h4>${mrList('kpis', d.kpis)}</section><section class="mr-card"><h4>Informações do projeto</h4>${mrList('info', d.info)}</section></div>
        <div class="mr-pane" data-pane="dem" hidden><p class="hint">Cada demanda traz os apontamentos vinculados a ela (um por linha).</p>
          <div class="mr-list" data-list="demandas">${d.demandas.map(mrDemand).join('')}</div><button type="button" class="btn btn-sm mr-add" data-mr-add="demandas">+ Adicionar demanda</button></div>
        <div class="mr-pane" data-pane="fin" hidden><p class="hint">Valor do projeto e notas lançadas na guia Financeiro.</p>
          <section class="mr-card"><h4>Indicadores financeiros</h4>${mrList('fin', d.fin)}</section><section class="mr-card"><h4>Notas</h4>${mrList('notas', d.notas)}</section></div>
        <div class="field" style="margin-top:16px"><label>Rodapé</label><input data-k="rodape" maxlength="1000" value="${esc(d.rodape)}"></div>
      </div>`, async () => {
      const out = {};
      host.querySelectorAll('[data-k]').forEach(i => { out[i.dataset.k] = i.value.trim(); });
      host.querySelectorAll('[data-list]').forEach(l => {
        out[l.dataset.list] = [...l.querySelectorAll(':scope > .mr-row, :scope > .mr-dem')].map(row => Object.fromEntries([...row.querySelectorAll('[data-f]')].map(i => [i.dataset.f, i.value.trim()])))
          .filter(row => l.dataset.list === 'demandas' ? row.d : Object.entries(row).some(([k, v]) => v && k !== 's'));
      });
      if (!out.titulo) throw new Error('Informe o título do relatório.');
      let rep;
      if (id) rep = await api('PUT', 'spot/reports/' + id, out);
      else rep = await api('POST', `spot/${st.id}/reports/manual`, { ...out, ref_date: host.querySelector('[data-ref]').value });
      A().toast('Relatório salvo.');
      setTimeout(() => openReport(rep.id), 300);
    }, 'Salvar e visualizar');
    const dlg = document.getElementById('dlg'), host = f.querySelector('.mr');
    dlg.className = 'wide';
    host.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
    host.addEventListener('click', e => {
      const tab = e.target.closest('[data-mr-tab]'), add = e.target.closest('[data-mr-add]'), rm = e.target.closest('[data-mr-rm]');
      if (tab) {
        host.querySelectorAll('[data-mr-tab]').forEach(t => t.classList.toggle('active', t === tab));
        host.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== tab.dataset.mrTab; });
      } else if (add) {
        const k = add.dataset.mrAdd, l = host.querySelector(`[data-list="${k}"]`);
        l.insertAdjacentHTML('beforeend', k === 'demandas' ? mrDemand({}) : mrRow(k, k === 'notas' ? { s: 'Emitida' } : {}));
        l.lastElementChild.querySelector('input').focus();
      } else if (rm) rm.closest('.mr-row, .mr-dem').remove();
    });
  }

  // ------------------------------------------------------------------ ações
  async function action(el) {
    const id = Number(el.dataset.id), a = el.dataset.action, dlg = document.getElementById('dlg');
    const del = async (path, msg) => { if (confirm(msg)) { await api('DELETE', path); A().toast('Excluído.'); await A().route(); } };
    switch (a) {
      case 'sp-new': await projectForm(); break;
      case 'sp-copy-project': await projectForm(null, id); break;
      case 'sp-edit-project': await projectForm(id); break;
      case 'sp-del-project': await del('spot/' + id, 'Excluir este projeto spot com todas as horas, demandas e relatórios?'); break;
      case 'sp-tab': st.tab = el.dataset.tab; document.querySelectorAll('[data-action="sp-tab"]').forEach(b => b.classList.toggle('active', b === el)); await renderTab(); break;
      case 'sp-vig-all': st.from = null; st.to = null; await renderTab(); break;
      case 'sp-new-hour': await hourForm(); break;
      case 'sp-new-manual': await manualForm(); break;
      case 'sp-edit-manual': dlg.close(); await manualForm(id); break;
      case 'sp-new-invoice': invoiceForm(); break;
      case 'sp-edit-invoice': invoiceForm(id); break;
      case 'sp-del-invoice': await del('spot/invoices/' + id, 'Excluir esta nota?'); break;
      case 'sp-new-file': fileForm(); break;
      case 'sp-del-file': await del('spot/files/' + id, 'Excluir este arquivo do escopo?'); break;
      case 'sp-list-tab': listTab = el.dataset.kind; await viewList(); break;
      case 'sp-import': pickReport('horas'); break;
      case 'sp-import-demand': pickReport('demandas'); break;
      case 'sp-import-action': pickReport('acoes'); break;
      case 'sp-import-report': pickReport('relatorio'); break;
      case 'sp-edit-hour': await hourForm(id); break;
      case 'sp-del-hour': await del('spot/hours/' + id, 'Excluir este lançamento de horas?'); break;
      case 'sp-new-demand': demandForm(); break;
      case 'sp-edit-demand': demandForm(id); break;
      case 'sp-del-demand': await del('spot/demands/' + id, 'Excluir esta demanda? As horas lançadas nela permanecem, sem demanda.'); break;
      case 'sp-new-req': requestForm(); break;
      case 'sp-edit-req': requestForm(id); break;
      case 'sp-del-req': await del('spot/requests/' + id, 'Excluir este pedido?'); break;
      case 'sp-feat-filter': st.featFilter = el.dataset.m; await renderTab(); break;
      case 'sp-edit-feature': featureForm(id); break;
      case 'sp-jr': st.tab = 'demandas'; st.reqFilter = el.dataset.f; st.reqQ = ''; await A().route(); document.getElementById('sp-body')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
      case 'sp-jr-feat': st.tab = 'features'; st.featFilter = '*'; st.featQ = ''; await A().route(); document.getElementById('sp-body')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
      case 'sp-open-feat': st.tab = 'features'; st.featFilter = '*'; st.featQ = ''; (st.ftOpen = st.ftOpen || new Set()).add(id); await A().route(); document.getElementById('sp-body')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
      case 'sp-req-filter': st.reqFilter = el.dataset.f; await renderTab(); break;
      case 'sp-new-action': actionForm(); break;
      case 'sp-edit-action': actionForm(id); break;
      case 'sp-del-action': await del('spot/actions/' + id, 'Excluir este item?'); break;
      case 'sp-new-report': reportForm(); break;
      case 'sp-new-model': modelForm(); break;
      case 'sp-open-report': await openReport(id); break;
      case 'sp-del-feature': {
        const f = (st.features || []).find(z => z.id === id), n = (st.requests || []).filter(r => r.feature_id === id).length, na = (st.ffiles || []).filter(z => z.feature_id === id).length;
        const msg = `Excluir ${fmtNo(f.number)} · ${f.name}?\n\n` + (n ? `${n} pedido(s) ligado(s) voltam para “Em homologação”, sem feature.\n` : '') + (na ? `${na} anexo(s) da feature serão apagados.\n` : '') + `O número ${fmtNo(f.number)} não será reaproveitado. Não dá para desfazer.`;
        if (confirm(msg)) { await api('DELETE', `spot/features/${id}${n ? '?unlink=1' : ''}`); A().toast('Feature excluída.'); await A().route(); }
        break; }
      case 'sp-del-report': await del('spot/reports/' + id, 'Excluir este relatório?'); break;
      case 'sp-edit-report': dlg.close(); await editReport(id); break;
      case 'sp-send-report': dlg.close(); await sendReport(id); break;
      case 'sp-rep-html': { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([evoReportDoc(st.repTitle, st.repBody, await evoLogoData())], { type: 'text/html;charset=utf-8' })); a.download = 'relatorio-' + String(st.data.name || 'projeto').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + todayIso() + '.html'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); A().toast('Relatório HTML gerado.'); break; }
      case 'sp-rep-save': { const r = await api('POST', `spot/${st.id}/reports/evo`, { titulo: st.repTitle, html: st.repBody, ref_date: todayIso() }); A().toast('Relatório gerado.'); await openReport(r.id); break; }
      case 'sp-edit-evo': dlg.close(); await evoReportEditor(id); break;
      case 'sp-rep-pdf': { const f = document.getElementById('rp-frame'); if (f && f.contentWindow) { f.contentWindow.focus(); f.contentWindow.print(); } break; }
      case 'sp-print-report': { const f = document.getElementById('sp-frame'); if (f && f.contentWindow) f.contentWindow.print(); break; }
    }
  }

  const view = arg => arg ? viewDetail(Number(arg)) : viewList();
  return { view, action };
})();
