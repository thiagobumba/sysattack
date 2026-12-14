/* SysAttack — Status Project: relatórios do estado atual do projeto, com prévia, PDF e envio por e-mail. */
const Stat = (() => {
  const { api, esc, fmt, ic } = SA;
  const A = () => window.App;
  const empty = (t, s) => `<div class="empty"><strong>${t}</strong>${s}</div>`;

  async function tab(host, pid) {
    const list = await api('GET', 'status-reports?project=' + pid);
    host.innerHTML = `<div class="bar-actions" style="margin-bottom:16px"><button class="btn btn-primary btn-sm" data-st="new">+ Gerar relatório</button></div>
      <p class="hint" style="margin:0 0 12px">Retrato do projeto no dia: situação, saúde, progresso, prazo, custo, marcos e tarefas. Gere, confira na prévia, salve em PDF ou envie por e-mail.</p>
      ${list.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Relatório</th><th>Referência</th><th>Gerado por</th><th>Envio</th><th></th></tr></thead><tbody>
        ${list.map(r => `<tr class="click" data-st="open" data-id="${r.id}"><td class="strong">${esc(r.title)}</td><td>${fmt(String(r.ref_date).slice(0, 10))}</td>
          <td>${esc(r.created_by)}<span class="small">${esc(String(r.created_at).slice(0, 16).replace('T', ' '))}</span></td>
          <td>${r.sent_at ? `<span class="badge b-green">Enviado</span><span class="small">${fmt(String(r.sent_at).slice(0, 10))}</span>` : '<span class="badge b-grey">Não enviado</span>'}</td>
          <td class="acts"><button class="icon-btn del" title="Excluir" aria-label="Excluir relatório" data-st="del" data-id="${r.id}">${ic('trash')}</button></td></tr>`).join('')}</tbody></table></div>`
        : empty('Nenhum relatório ainda', 'Clique em “Gerar relatório” para criar o primeiro retrato do projeto.')}`;
    host.onclick = async e => {
      const el = e.target.closest('[data-st]');
      if (!el || !host.contains(el)) return;
      e.stopPropagation();
      const id = el.dataset.id;
      try {
        if (el.dataset.st === 'new') generateForm(pid);
        else if (el.dataset.st === 'open') await openReport(id, pid);
        else if (el.dataset.st === 'del' && await confirmDelete()) {
          await api('DELETE', 'status-reports/' + id);
          A().toast('Relatório excluído.');
          await tab(host, pid);
        }
      } catch (ex) { A().toast(ex.message); }
    };
  }

  const confirmDelete = async () => window.confirm('Excluir este relatório? Esta ação não pode ser desfeita.');

  function generateForm(pid) {
    const p = A().view.project;
    A().openDialog('Gerar relatório de status', `
      <div class="field full"><label for="st-t">Título</label><input id="st-t" name="title" maxlength="200" value="Status Project · ${esc(p.name)}"></div>
      <p class="hint full">Os números vêm direto do projeto (tarefas, marcos, custo e saúde) e ficam gravados como estão hoje. Para atualizar depois, gere um novo relatório.</p>`,
      async d => {
        const r = await api('POST', 'status-reports', { project_id: pid, title: d.title });
        A().toast('Relatório gerado.');
        setTimeout(() => openReport(r.id, pid), 300);
      }, 'Gerar');
  }

  async function openReport(id, pid) {
    const r = await api('GET', 'status-reports/' + id);
    const dlg = document.getElementById('dlg');
    dlg.className = 'wide';
    dlg.innerHTML = `<div class="dlg-head"><h2>${esc(r.title)}</h2><button class="icon-btn" data-action="close" aria-label="Fechar">${ic('x')}</button></div><div class="dlg-body">
      <iframe class="preview" id="st-frame" src="api/status-reports/${r.id}/html" title="${esc(r.title)}" style="height:60vh"></iframe>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap">
        <button class="btn btn-sm" id="st-print">Imprimir / salvar PDF</button>
        <button class="btn btn-sm btn-primary" id="st-send">Enviar por e-mail</button></div></div>`;
    dlg.querySelector('#st-print').onclick = () => { const f = document.getElementById('st-frame'); if (f && f.contentWindow) f.contentWindow.print(); };
    dlg.querySelector('#st-send').onclick = () => sendForm(r.id);
    dlg.showModal();
  }

  function sendForm(id) {
    A().openDialog('Enviar por e-mail', `
      <div class="field full"><label for="st-to">Para</label><input id="st-to" name="to" maxlength="1000" placeholder="email1@empresa.com; email2@empresa.com" required></div>
      <div class="field full"><label for="st-cc">CC (cópia)</label><input id="st-cc" name="cc" maxlength="1000" placeholder="Opcional. Separe vários e-mails com ponto e vírgula (;)"></div>
      <div class="field full"><label for="st-bcc">CCO (cópia oculta)</label><input id="st-bcc" name="bcc" maxlength="1000" placeholder="Opcional. Os demais destinatários não veem estes endereços"></div>
      <p class="hint full">Separe vários e-mails com ponto e vírgula (;). O relatório vai no corpo do e-mail. Requer SMTP configurado (veja o README).</p>`,
      async d => {
        const res = await api('POST', `status-reports/${id}/send`, d);
        A().toast(res.delivered ? 'E-mail enviado para ' + res.to : 'Modo de teste (smtp.dev): e-mail não enviado de fato.');
      }, 'Enviar');
  }

  return { tab };
})();
