(function () {
    'use strict';

    /* ================= Mock data ================= */
    const CATALOG = {
        'Utilidades': [
            ['Balde Plástico 10L', 'Uso doméstico e industrial'],
            ['Vassoura de Piaçava', 'Cabo de madeira 1,20m'],
            ['Rodo Duplo 40cm', 'Base emborrachada'],
            ['Lixeira com Pedal 20L', 'Aço inox escovado'],
            ['Mangueira de Jardim 15m', 'Reforçada com engate'],
            ['Varal Retrátil', 'Fixação em parede'],
        ],
        'Limpeza': [
            ['Detergente Neutro 500ml', 'Concentrado, uso geral'],
            ['Água Sanitária 1L', 'Alvejante clorado'],
            ['Sabão em Pó 1kg', 'Ação removedora de manchas'],
            ['Desinfetante Lavanda 2L', 'Fragrância prolongada'],
            ['Esponja Multiuso (kit 3un)', 'Dupla face'],
            ['Álcool 70% 1L', 'Antisséptico'],
        ],
        'Alimentos': [
            ['Arroz Integral 1kg', 'Tipo 1, grãos longos'],
            ['Feijão Carioca 1kg', 'Safra atual'],
            ['Óleo de Soja 900ml', 'Garrafa PET'],
            ['Café Torrado 500g', 'Moagem fina'],
            ['Açúcar Refinado 1kg', 'Embalagem lacrada'],
            ['Macarrão Espaguete 500g', 'Sêmola de trigo'],
        ],
        'Eletrônicos': [
            ['Lâmpada LED 9W', 'Luz branca 6500K'],
            ['Pilha Alcalina AA (par)', 'Duração estendida'],
            ['Carregador USB-C 20W', 'Entrada bivolt'],
            ['Extensão Elétrica 3m', '3 tomadas'],
            ['Fita Isolante 10m', 'Uso profissional'],
            ['Adaptador Multiplug', '4 saídas'],
        ],
        'Papelaria': [
            ['Caderno Universitário 96fl', 'Capa dura'],
            ['Caneta Esferográfica (kit 10un)', 'Ponta 1.0mm'],
            ['Papel Sulfite A4 (500fl)', '75g/m²'],
            ['Pasta Catálogo 50 envelopes', 'Ofício'],
            ['Grampeador Médio', 'Capacidade 20 folhas'],
            ['Post-it Colorido', 'Bloco 100 folhas'],
        ],
        'Bebidas': [
            ['Água Mineral 500ml (fardo)', '12 unidades'],
            ['Refrigerante Cola 2L', 'Retornável'],
            ['Suco de Uva Integral 1L', 'Sem conservantes'],
            ['Café Solúvel 200g', 'Vidro'],
            ['Chá Verde (caixa 20un)', 'Sachês individuais'],
            ['Energético 250ml', 'Lata'],
        ],
    };

    // Categorias cujos itens possuem data de validade (perecíveis).
    // Eletrônicos e Papelaria não vencem, então ficam sem essa informação.
    const PERISHABLE_CATEGORIES = ['Alimentos', 'Bebidas', 'Limpeza'];

    function addDays(date, days) {
        const d = new Date(date);
        d.setDate(d.getDate() + days);
        return d;
    }

    function toIsoDate(date) {
        return date.toISOString().slice(0, 10);
    }

    function seedProducts() {
        const list = [];
        let seq = 1;
        Object.keys(CATALOG).forEach((category) => {
            CATALOG[category].forEach(([name, desc]) => {
                // pseudo-aleatório determinístico baseado no índice, para um resultado plausível
                const r = (seq * 37) % 100;
                const minStock = 10 + (seq % 4) * 5;
                let quantity;
                if (r < 18) quantity = Math.max(0, Math.round(minStock * 0.25));
                else if (r < 40) quantity = Math.round(minStock * 0.7);
                else quantity = minStock + 10 + (seq % 6) * 8;
                const price = 6 + ((seq * 13) % 90) + 0.9;

                // Data de validade determinística: alguns itens já vencidos,
                // outros vencendo em breve, a maioria dentro da validade.
                let validade = null;
                if (PERISHABLE_CATEGORIES.includes(category)) {
                    const offsetDays = ((seq * 53) % 150) - 20;
                    validade = toIsoDate(addDays(new Date(), offsetDays));
                }

                list.push({
                    id: seq,
                    name,
                    desc,
                    category,
                    quantity,
                    minStock,
                    price: Math.round(price * 100) / 100,
                    validade,
                });
                seq++;
            });
        });
        return list;
    }

    /* Converte o formato retornado pela API (produtos.* do schema.sql)
       para o formato usado pelas funções de renderização desta tela. */
    function mapApiProduct(p) {
        return {
            id: p.id_produto,
            name: p.nome,
            desc: p.descricao || '',
            category: p.categoria,
            quantity: Number(p.quantidade),
            minStock: Number(p.estoque_minimo),
            price: p.preco_venda !== null ? Number(p.preco_venda) : null,
            costPrice: p.preco_custo !== null ? Number(p.preco_custo) : 0,
            barcode: p.codigo_barras || '',
            unit: p.unidade,
            lote: p.lote || null,
            validade: p.validade,
            status: p.status,
        };
    }

    let products = [];
    // true quando os produtos vieram da API real (usuário autenticado);
    // false enquanto a tela mostra o catálogo de demonstração (visitante).
    let usingRealApi = false;
    // Perfil do usuário autenticado (null para o visitante da demo pública).
    // RN04: só o Administrador pode alterar preços de produtos.
    // Permissoes do usuario autenticado (vazio para o visitante da demo).
    let usuarioPermissoes = [];

    /* ================= State ================= */
    const state = {
        search: '',
        category: '',
        status: '',
        validade: '',
        page: 1,
        pageSize: 15,
    };

    /* ================= Helpers ================= */
    /* Faixa, em relação ao estoque mínimo, em que o produto ainda está
       acima do mínimo mas perto o suficiente para merecer aviso. */

    function getStatus(product) {
        // RN03: produto com vendas é inativado em vez de excluído. Ele segue
        // na lista (o histórico continua apontando para ele), mas não pode
        // aparecer como "Em estoque": não está à venda.
        if (product.status === 'inativo') return 'Inativo';
        // Regra única do sistema (api.js), a mesma do Relatório.
        return window.HYDRA_SITUACAO_ROTULOS[window.hydraSituacaoEstoque(product.quantity, product.minStock)];
    }

    /* "Esgotado" divide o vermelho com "Crítico": são os dois estados que
       exigem reposição, e inventar uma terceira cor só diluiria o alerta. */
    function statusBadgeClass(status) {
        if (status === 'Esgotado' || status === 'Crítico') return 'hydro-badge-critical';
        if (status === 'Baixo') return 'hydro-badge-low';
        if (status === 'Atenção') return 'hydro-badge-attention';
        if (status === 'Inativo') return 'hydro-badge-neutral';
        return 'hydro-badge-ok';
    }

    const EXPIRY_WARNING_DAYS = 30;

    function getExpiryStatus(product) {
        if (!product.validade) return null;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const expiry = new Date(`${product.validade}T00:00:00`);
        const diffDays = Math.round((expiry - today) / 86400000);
        if (diffDays < 0) return 'Vencido';
        if (diffDays <= EXPIRY_WARNING_DAYS) return 'Vence em breve';
        return 'Válido';
    }

    function expiryBadgeClass(status) {
        if (status === 'Vencido') return 'hydro-badge-critical';
        if (status === 'Vence em breve') return 'hydro-badge-low';
        return 'hydro-badge-ok';
    }

    function formatDate(isoDate) {
        if (!isoDate) return '';
        const [y, m, d] = isoDate.split('-');
        return `${d}/${m}/${y}`;
    }

    /* Data de hoje em YYYY-MM-DD no fuso local. toISOString() não serve
       aqui: é UTC, então em UTC-3 depois das 21h devolveria o dia seguinte
       e recusaria um produto que vence hoje. (O toIsoDate acima é só para
       as datas do catálogo de demonstração.) */
    function todayIso() {
        const d = new Date();
        const mes = String(d.getMonth() + 1).padStart(2, '0');
        const dia = String(d.getDate()).padStart(2, '0');
        return `${d.getFullYear()}-${mes}-${dia}`;
    }

    /* Mesma normalização do cadastro (produtos.js): colapsa espaços, corta
       no tamanho da coluna e reaproveita a grafia de uma categoria já usada
       na loja, para "bebidas" e " Bebidas " não virarem duas opções no
       filtro. Duplicada de propósito — o projeto não tem bundler e cada
       tela carrega seu próprio script. */
    function normalizeCategory(value, existing) {
        const cleaned = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (!cleaned) return '';
        const hit = (existing || []).find(
            (c) => c.toLocaleLowerCase('pt-BR') === cleaned.toLocaleLowerCase('pt-BR')
        );
        return hit || cleaned.charAt(0).toLocaleUpperCase('pt-BR') + cleaned.slice(1);
    }

    // Formata "YYYY-MM-DD HH:MM:SS" (retorno do MySQL) como "DD/MM/AAAA HH:MM".
    function formatDateTime(datetime) {
        const [datePart, timePart] = String(datetime).split(' ');
        const [y, m, d] = datePart.split('-');
        const hm = (timePart || '').slice(0, 5);
        return `${d}/${m}/${y}${hm ? ' ' + hm : ''}`;
    }

    /* A coluna "quantidade" é DECIMAL(10,3) no banco, então o MySQL devolve
       "20.000" para 20 unidades. Normaliza para o padrão pt-BR, descartando
       casas decimais vazias, e acrescenta a unidade do produto. */
    function formatQuantity(value, unit) {
        const n = Number(value);
        if (!Number.isFinite(n)) return String(value);
        return window.hydraFormatarQuantidade(n, unit);
    }

    function formatCurrency(value) {
        if (value === null || value === undefined) return '—';
        return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    /* Esgotado e Crítico no topo: a tela abre mostrando o que precisa de
       reposição, em vez da ordem alfabética. */
    const URGENCIA = { 'Esgotado': 0, 'Crítico': 1, 'Baixo': 2, 'Atenção': 3, 'Em estoque': 4, 'Inativo': 5 };

    function getFilteredProducts() {
        return products.filter((p) => {
            const status = getStatus(p);
            const matchesSearch = !state.search || p.name.toLowerCase().includes(state.search);
            const matchesCategory = !state.category || p.category === state.category;
            const matchesStatus = !state.status || status === state.status;
            // "Não vence" = produto sem data de validade (QA 010).
            const statusValidade = getExpiryStatus(p) || 'Não vence';
            const matchesValidade = !state.validade || statusValidade === state.validade;
            return matchesSearch && matchesCategory && matchesStatus && matchesValidade;
        }).sort((a, b) =>
            (URGENCIA[getStatus(a)] ?? 9) - (URGENCIA[getStatus(b)] ?? 9)
            || a.name.localeCompare(b.name, 'pt-BR'));
    }

    /* ================= Rendering: filters (category options) ================= */
    function renderCategoryOptions() {
        const select = document.getElementById('hydroFilterCategoria');
        const current = select.value;
        const categories = Array.from(new Set(products.map((p) => p.category))).sort();
        select.innerHTML =
            '<option value="">Todas as categorias</option>' +
            categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        select.value = current;
    }

    /* ================= Rendering: table ================= */
    function renderTable() {
        const filtered = getFilteredProducts();
        const totalItems = filtered.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / state.pageSize));
        if (state.page > totalPages) state.page = totalPages;
        if (state.page < 1) state.page = 1;

        const start = (state.page - 1) * state.pageSize;
        const pageItems = filtered.slice(start, start + state.pageSize);

        const tbody = document.getElementById('hydroTableBody');
        const emptyState = document.getElementById('hydroEmptyState');

        if (pageItems.length === 0) {
            tbody.innerHTML = '';
            emptyState.classList.add('hydro-is-visible');
        } else {
            emptyState.classList.remove('hydro-is-visible');
            tbody.innerHTML = pageItems
                .map((p) => {
                    const status = getStatus(p);
                    const expiryStatus = getExpiryStatus(p);
                    // O selo aparece sempre, inclusive em "Válido": sem ele,
                    // uma data sozinha obriga a conferir o calendário de cabeça.
                    const expiryCell = p.validade
                        ? `<div class="hydro-expiry-cell">
                             <span class="hydro-expiry-date">${formatDate(p.validade)}</span>
                             <span class="hydro-badge ${expiryBadgeClass(expiryStatus)}">${expiryStatus}</span>
                           </div>`
                        : `<div class="hydro-expiry-cell">
                             <span class="hydro-badge hydro-badge-neutral">Não vence</span>
                           </div>`;
                    return `
          <tr data-id="${p.id}">
            <td class="hydro-product-cell-wrap" data-label="Produto">
              <div class="hydro-product-cell">
                <div>
                  <div class="hydro-product-name">${escapeHtml(p.name)}</div>
                  <div class="hydro-product-desc">${escapeHtml(p.desc)}</div>
                </div>
              </div>
            </td>
            <td data-label="Lote">${p.lote ? escapeHtml(p.lote) : '<span class="hydro-text-muted">—</span>'}</td>
            <td data-label="Categoria">${escapeHtml(p.category)}</td>
            <td class="hydro-qty" data-label="Quantidade">${formatQuantity(p.quantity, p.unit)}</td>
            <td data-label="Estoque mínimo">${formatQuantity(p.minStock, p.unit)}</td>
            <td data-label="Validade">${expiryCell}</td>
            <td data-label="Status"><span class="hydro-badge ${statusBadgeClass(status)}">${status}</span></td>
            <td class="hydro-col-actions" data-label="Ações">
              <div class="hydro-row-actions">
                <button class="hydro-action-btn hydro-action-view" title="Ver detalhes" aria-label="Ver detalhes de ${escapeHtml(p.name)}" data-id="${p.id}"><i class="hydro-ic hydro-ic-eye"></i></button>
                ${podeGerenciarProdutos() ? `<button class="hydro-action-btn hydro-action-edit" title="Editar produto" aria-label="Editar ${escapeHtml(p.name)}" data-id="${p.id}"><i class="hydro-ic hydro-ic-pencil"></i></button>` : ''}
                <button class="hydro-action-btn hydro-action-history" title="Histórico de movimentações" aria-label="Histórico de movimentações de ${escapeHtml(p.name)}" data-id="${p.id}"><i class="hydro-ic hydro-ic-history"></i></button>
                ${podeGerenciarProdutos() ? `<button class="hydro-action-btn hydro-action-delete" title="Excluir produto" aria-label="Excluir ${escapeHtml(p.name)}" data-id="${p.id}"><i class="hydro-ic hydro-ic-trash"></i></button>` : ''}
              </div>
            </td>
          </tr>`;
                })
                .join('');
        }

        renderFooter(totalItems, start, pageItems.length, totalPages);
        bindRowActions();
    }

    function renderFooter(totalItems, start, shownCount, totalPages) {
        const footerCount = document.getElementById('hydroFooterCount');
        if (totalItems === 0) {
            footerCount.textContent = 'Mostrando 0 a 0 de 0 itens';
        } else {
            footerCount.textContent = `Mostrando ${start + 1} a ${start + shownCount} de ${totalItems} itens`;
        }

        const pagination = document.getElementById('hydroPagination');
        const pages = buildPageList(state.page, totalPages);

        let html = `<button class="hydro-page-btn" id="hydroPagePrev" ${state.page === 1 ? 'disabled' : ''} aria-label="Página anterior"><i class="hydro-ic hydro-ic-chevron-left"></i></button>`;
        pages.forEach((item) => {
            if (item === '...') {
                html += `<span class="hydro-page-ellipsis">…</span>`;
            } else {
                html += `<button class="hydro-page-btn ${item === state.page ? 'hydro-active' : ''}" data-page="${item}">${item}</button>`;
            }
        });
        html += `<button class="hydro-page-btn" id="hydroPageNext" ${state.page === totalPages ? 'disabled' : ''} aria-label="Próxima página"><i class="hydro-ic hydro-ic-chevron-right"></i></button>`;

        pagination.innerHTML = html;

        pagination.querySelectorAll('[data-page]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.page = Number(btn.dataset.page);
                renderTable();
            });
        });
        const prevBtn = document.getElementById('hydroPagePrev');
        const nextBtn = document.getElementById('hydroPageNext');
        if (prevBtn) prevBtn.addEventListener('click', () => { state.page--; renderTable(); });
        if (nextBtn) nextBtn.addEventListener('click', () => { state.page++; renderTable(); });
    }

    function buildPageList(current, total) {
        if (total <= 5) {
            return Array.from({ length: total }, (_, i) => i + 1);
        }
        const pages = [1];
        if (current > 3) pages.push('...');
        const start = Math.max(2, current - 1);
        const end = Math.min(total - 1, current + 1);
        for (let i = start; i <= end; i++) pages.push(i);
        if (current < total - 2) pages.push('...');
        pages.push(total);
        return pages;
    }

    /* ================= Row actions ================= */
    function bindRowActions() {
        document.querySelectorAll('.hydro-action-view').forEach((btn) =>
            btn.addEventListener('click', () => openViewModal(Number(btn.dataset.id)))
        );
        document.querySelectorAll('.hydro-action-edit').forEach((btn) =>
            btn.addEventListener('click', () => openEditModal(Number(btn.dataset.id)))
        );
        document.querySelectorAll('.hydro-action-history').forEach((btn) =>
            btn.addEventListener('click', () => openHistoryModal(Number(btn.dataset.id)))
        );
        document.querySelectorAll('.hydro-action-delete').forEach((btn) =>
            btn.addEventListener('click', () => openDeleteModal(Number(btn.dataset.id)))
        );
    }

    /* ================= Modal engine ================= */
    const modalOverlay = document.getElementById('hydroModalOverlay');
    const modalTitle = document.getElementById('hydroModalTitle');
    const modalBody = document.getElementById('hydroModalBody');
    const modalFooter = document.getElementById('hydroModalFooter');
    const inventoryCameraModal = document.getElementById('hydroInventoryCameraModal');
    const inventoryCameraVideo = document.getElementById('hydroInventoryCameraVideo');
    const inventoryCameraStatus = document.getElementById('hydroInventoryCameraStatus');
    let activeInventoryScanner = null;
    let inventoryCameraRequest = 0;

    function closeInventoryCamera() {
        inventoryCameraRequest++;
        if (activeInventoryScanner) activeInventoryScanner.stop();
        activeInventoryScanner = null;
        inventoryCameraModal.hidden = true;
    }

    inventoryCameraModal.addEventListener('click', (event) => {
        if (event.target.closest('[data-inventory-camera-close]')) closeInventoryCamera();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !inventoryCameraModal.hidden) {
            closeInventoryCamera();
            // A câmera abre por cima do "Editar produto": o Esc fecha só a
            // câmera. Sem isto o mesmo Esc fechava também o formulário
            // (listener registrado logo abaixo) e as edições se perdiam.
            event.stopImmediatePropagation();
        }
    });

    function startInventoryCamera(input) {
        const request = ++inventoryCameraRequest;
        inventoryCameraModal.hidden = false;
        inventoryCameraStatus.textContent = 'Solicitando acesso à câmera…';
        window.HydraBarcodeScanner.start(
            inventoryCameraVideo,
            (value) => {
                const digits = String(value || '').trim();
                if (!/^\d{8,14}$/.test(digits)) {
                    inventoryCameraStatus.textContent = 'Código lido fora do limite de 8 a 14 dígitos. Tente novamente.';
                    return;
                }
                input.value = digits;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                closeInventoryCamera();
                input.focus();
            },
            (error) => {
                inventoryCameraStatus.textContent = error.message || 'Não foi possível ler o código.';
            }
        ).then((scanner) => {
            if (request !== inventoryCameraRequest || inventoryCameraModal.hidden) {
                scanner.stop();
                return;
            }
            activeInventoryScanner = scanner;
            inventoryCameraStatus.textContent = 'Aponte a câmera para o código de barras.';
        }).catch((error) => {
            if (request === inventoryCameraRequest && !inventoryCameraModal.hidden) {
                inventoryCameraStatus.textContent = error.message || 'Não foi possível iniciar a câmera.';
            }
        });
    }

    function openModal({ title, bodyHtml, footerHtml, onMount, largo }) {
        modalTitle.textContent = title;
        modalBody.innerHTML = bodyHtml;
        modalFooter.innerHTML = footerHtml;
        // "largo": formulário com campos lado a lado (Editar produto).
        modalOverlay.querySelector('.hydro-modal').classList.toggle('hydro-modal--largo', Boolean(largo));
        modalOverlay.classList.add('hydro-show');
        if (onMount) onMount();
    }

    function closeModal() {
        closeInventoryCamera();
        modalOverlay.classList.remove('hydro-show');
    }

    // O "x" do cabeçalho foi removido: cada modal fecha pelo botão
    // "Fechar"/"Cancelar" do rodapé, pelo Esc ou clicando fora.
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) closeModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeModal();
    });

    /* ---- View modal ---- */
    function openViewModal(id) {
        const p = products.find((x) => x.id === id);
        if (!p) return;
        const status = getStatus(p);
        const expiryStatus = getExpiryStatus(p);
        const validadeValue = p.validade
            ? `${formatDate(p.validade)}${expiryStatus !== 'Válido' ? ` <span class="hydro-badge ${expiryBadgeClass(expiryStatus)}">${expiryStatus}</span>` : ''}`
            : 'Não aplicável';
        openModal({
            title: p.name,
            bodyHtml: `
        <div class="hydro-detail-row"><span>Descrição</span><span>${escapeHtml(p.desc)}</span></div>
        <div class="hydro-detail-row"><span>Lote</span><span>${p.lote ? escapeHtml(p.lote) : '—'}</span></div>
        <div class="hydro-detail-row"><span>Categoria</span><span>${escapeHtml(p.category)}</span></div>
        <div class="hydro-detail-row"><span>Quantidade</span><span>${formatQuantity(p.quantity, p.unit)}</span></div>
        <div class="hydro-detail-row"><span>Estoque mínimo</span><span>${formatQuantity(p.minStock, p.unit)}</span></div>
        <div class="hydro-detail-row"><span>Validade</span><span>${validadeValue}</span></div>
        <div class="hydro-detail-row"><span>Preço unitário</span><span>${p.price === null ? 'Defina o preço deste item' : formatCurrency(p.price)}</span></div>
        <div class="hydro-detail-row"><span>Valor em estoque</span><span>${p.price === null ? '—' : formatCurrency(p.price * p.quantity)}</span></div>
        <div class="hydro-detail-row"><span>Status</span><span><span class="hydro-badge ${statusBadgeClass(status)}">${status}</span></span></div>
      `,
            footerHtml: `<button class="hydro-btn hydro-btn-outline hydro-btn-sm" id="hydroModalOkBtn">Fechar</button>`,
        });
        document.getElementById('hydroModalOkBtn').addEventListener('click', closeModal);
    }

    /* ---- Edit modal ---- */
    function openEditModal(id) {
        const p = products.find((x) => x.id === id);
        if (!p) return;
        const categories = Array.from(new Set(products.map((x) => x.category))).sort();

        // RN04 — só o Administrador pode alterar preços de produtos; para os
        // demais perfis (Estoquista), os campos de preço nem aparecem no
        // formulário de edição.
        // RN04 - quem edita preco e quem tem "produtos.editar_preco", a
        // mesma permissao que o back-end exige; antes a tela olhava o
        // perfil legado e escondia o campo de um cargo que tinha a
        // permissao, ou mostrava para um que nao tinha.
        const podeEditarPreco = usuarioPermissoes.includes('produtos.editar_preco');
        const priceFieldsHtml = podeEditarPreco
            ? `
        <fieldset class="hydro-edit-secao">
          <legend>Preços</legend>
          <div class="hydro-edit-linha">
            <div class="hydro-form-group">
              <label for="hydroEditCostPrice">Preço de custo <span class="hydro-edit-opcional">(opcional)</span></label>
              <div class="hydro-edit-prefixo"><span>R$</span>
                <input type="number" id="hydroEditCostPrice" min="0" step="0.01" placeholder="0,00" value="${p.costPrice || ''}">
              </div>
            </div>
            <div class="hydro-form-group">
              <label for="hydroEditSalePrice">Preço de venda</label>
              <div class="hydro-edit-prefixo"><span>R$</span>
                <input type="number" id="hydroEditSalePrice" min="0" step="0.01" placeholder="0,00" value="${p.price === null ? '' : p.price}">
              </div>
            </div>
          </div>
        </fieldset>`
            : '';

        /* A quantidade e a descrição saíram deste formulário para evitar
           erros. A quantidade só muda por "Entrada de Estoque" e "Saída de
           Estoque", que registram o motivo de cada movimentação; aqui ela
           aparece só para consulta. A descrição continua gravada no produto
           e é reenviada sem mudança ao salvar (o back-end trata campo
           ausente como vazio e a apagaria). */
        openModal({
            title: 'Editar produto',
            largo: true,
            bodyHtml: `
        <fieldset class="hydro-edit-secao">
          <legend>Produto</legend>
          <div class="hydro-form-group">
            <label for="hydroEditName">Nome do produto</label>
            <input type="text" id="hydroEditName" value="${escapeHtml(p.name)}">
          </div>
          <div class="hydro-form-group">
            <label for="hydroEditCategory">Categoria</label>
            <input type="text" id="hydroEditCategory" list="hydroEditCategoryList" maxlength="60"
                   autocomplete="off" value="${escapeHtml(p.category)}">
            <datalist id="hydroEditCategoryList">
              ${categories.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('')}
            </datalist>
          </div>
          <div class="hydro-form-group">
            <label for="hydroEditBarcode">Código de barras <span class="hydro-edit-opcional">(opcional)</span></label>
            <div class="hydro-barcode-input-row">
              <input type="text" id="hydroEditBarcode" inputmode="numeric" minlength="8" maxlength="14"
                     pattern="[0-9]{8,14}" autocomplete="off" placeholder="8 a 14 dígitos"
                     value="${escapeHtml(p.barcode || '')}" aria-describedby="hydroEditBarcodeAjuda">
              <button type="button" class="hydro-btn hydro-btn-outline hydro-btn-sm" id="hydroEditBarcodeCamera">
                <i class="hydro-ic hydro-ic-camera" aria-hidden="true"></i> Ler com câmera
              </button>
            </div>
            <span class="hydro-edit-ajuda" id="hydroEditBarcodeAjuda">Pode ficar vazio. Se informado, use de 8 a 14 números.</span>
          </div>
        </fieldset>${priceFieldsHtml}
        <fieldset class="hydro-edit-secao">
          <legend>Estoque</legend>
          <p class="hydro-edit-estoque-atual">
            <span>Estoque atual</span>
            <strong>${escapeHtml(formatQuantity(p.quantity, p.unit))}</strong>
          </p>
          <p class="hydro-edit-ajuda">Para mudar a quantidade, use <strong>Entrada de Estoque</strong> ou <strong>Saída de Estoque</strong>: assim fica registrado o motivo.</p>
          <div class="hydro-edit-linha">
            <div class="hydro-form-group">
              <label for="hydroEditMin">Estoque mínimo</label>
              <input type="number" id="hydroEditMin" min="0" value="${p.minStock}" aria-describedby="hydroEditMinAjuda">
              <span class="hydro-edit-ajuda" id="hydroEditMinAjuda">Use 0 para não receber alerta.</span>
            </div>
            <div class="hydro-form-group">
              <label for="hydroEditValidade">Data de validade <span class="hydro-edit-opcional">(opcional)</span></label>
              <input type="date" id="hydroEditValidade" value="${p.validade || ''}"
                     min="${p.validade && p.validade < todayIso() ? p.validade : todayIso()}">
            </div>
          </div>
        </fieldset>
      `,
            footerHtml: `
        <button class="hydro-btn hydro-btn-outline hydro-btn-sm" id="hydroModalCancelBtn">Cancelar</button>
        <button class="hydro-btn hydro-btn-primary hydro-btn-sm" id="hydroModalSaveBtn">Salvar alterações</button>
      `,
        });

        document.getElementById('hydroModalCancelBtn').addEventListener('click', closeModal);
        const editBarcodeInput = document.getElementById('hydroEditBarcode');
        editBarcodeInput.addEventListener('input', () => {
            editBarcodeInput.value = editBarcodeInput.value.replace(/\D/g, '').slice(0, 14);
        });
        document.getElementById('hydroEditBarcodeCamera').addEventListener('click', () => {
            startInventoryCamera(editBarcodeInput);
        });
        document.getElementById('hydroModalSaveBtn').addEventListener('click', async () => {
            const name = document.getElementById('hydroEditName').value.trim();
            const category = normalizeCategory(document.getElementById('hydroEditCategory').value, categories);
            const minStockRaw = document.getElementById('hydroEditMin').value.trim();
            const minStock = Math.max(0, Number(minStockRaw) || 0);
            const validade = document.getElementById('hydroEditValidade').value || null;
            const barcode = editBarcodeInput.value.trim();
            // Só existem no formulário para quem tem produtos.editar_preco (RN04).
            const costPriceInput = document.getElementById('hydroEditCostPrice');
            const salePriceInput = document.getElementById('hydroEditSalePrice');
            const costPrice = costPriceInput ? Number(costPriceInput.value) || 0 : p.costPrice || 0;
            const salePrice = salePriceInput
                ? (salePriceInput.value.trim() === '' ? null : Number(salePriceInput.value))
                : p.price;

            if (!name) {
                showToast('Informe o nome do produto');
                return;
            }
            // A categoria virou campo livre (antes era um <select>, que nunca
            // podia ficar vazio) — sem esta guarda o usuário só veria a
            // mensagem genérica do back-end.
            if (!category) {
                showToast('Informe a categoria do produto');
                return;
            }
            if (barcode !== '' && !/^\d{8,14}$/.test(barcode)) {
                showToast('Código de barras: informe de 8 a 14 dígitos numéricos ou deixe vazio');
                editBarcodeInput.focus();
                return;
            }
            // RN02: apagar o campo não pode virar 0 em silêncio.
            if (minStockRaw === '' || Number(minStockRaw) < 0) {
                limparErrosDeCampo();
                marcarErroDeCampo('estoque_minimo', 'Informe o estoque mínimo (use 0 se não precisar de alerta)');
                return;
            }
            if (salePriceInput && salePrice !== null && (!Number.isFinite(salePrice) || salePrice <= 0)) {
                showToast('Informe um preço de venda válido');
                return;
            }
            if (salePriceInput && salePrice === null && p.price !== null) {
                showToast('Informe um preço de venda válido');
                return;
            }
            // Mesma regra do cadastro, mas só quando a data muda: um produto
            // que venceu na prateleira continua editável (RF19).
            if (validade && validade !== p.validade && validade < todayIso()) {
                showToast('A data de validade informada já passou');
                return;
            }

            if (usingRealApi) {
                const saveBtn = document.getElementById('hydroModalSaveBtn');
                saveBtn.disabled = true;
                try {
                    /* Sem "quantidade" no corpo: a edição não mexe no saldo
                       (ele só muda por Entrada/Saída de Estoque). A descrição
                       vai com o valor atual, para o back-end não apagá-la. */
                    const body = {
                        nome: name,
                        descricao: p.desc,
                        categoria: category,
                        codigo_barras: barcode || null,
                        preco_custo: costPrice || null,
                        preco_venda: salePrice,
                        estoque_minimo: minStock,
                        unidade: p.unit,
                        // O modal de edicao ainda nao expoe o lote; reenviar o
                        // valor atual evita que o PUT o apague (o backend trata
                        // campo ausente como vazio).
                        lote: p.lote,
                        validade,
                        status: p.status || 'ativo',
                    };
                    limparErrosDeCampo();
                    const { produto } = await window.hydraApi(`/produtos/${p.id}`, {
                        method: 'PUT',
                        body,
                    });
                    Object.assign(p, mapApiProduct(produto));
                    closeModal();
                    refreshAll();
                    showToast('Produto atualizado com sucesso');
                } catch (err) {
                    marcarErroDeCampo(err.data && err.data.campo, err.message);
                    showToast(err.message);
                    saveBtn.disabled = false;
                }
                return;
            }

            p.name = name;
            p.category = category;
            p.barcode = barcode;
            p.minStock = minStock;
            p.validade = validade;
            if (salePriceInput) {
                p.costPrice = costPrice;
                p.price = salePrice;
            }

            closeModal();
            refreshAll();
            showToast('Produto atualizado com sucesso');
        });
    }

    /* ---- Histórico de movimentações (RF10) ---- */
    async function openHistoryModal(id) {
        const p = products.find((x) => x.id === id);
        if (!p) return;

        openModal({
            title: `Movimentações — ${p.name}`,
            bodyHtml: '<p class="hydro-detail-row"><span>Carregando…</span></p>',
            footerHtml: `<button class="hydro-btn hydro-btn-outline hydro-btn-sm" id="hydroModalOkBtn">Fechar</button>`,
        });
        document.getElementById('hydroModalOkBtn').addEventListener('click', closeModal);

        if (!usingRealApi) {
            modalBody.innerHTML = '<p class="hydro-detail-row"><span>Histórico de movimentações disponível após login (demonstração não guarda esse histórico).</span></p>';
            return;
        }

        try {
            const { movimentacoes } = await window.hydraApi(`/produtos/${p.id}/movimentacoes`);
            if (!movimentacoes.length) {
                modalBody.innerHTML = '<p class="hydro-detail-row"><span>Nenhuma movimentação registrada para este produto.</span></p>';
                return;
            }
            const ORIGEM_LABELS = { cadastro: 'Cadastro', ajuste_manual: 'Ajuste manual', venda: 'Venda', cancelamento_venda: 'Venda cancelada' };
            modalBody.innerHTML = movimentacoes
                .map((m) => {
                    const tipoLabel = m.tipo === 'entrada' ? 'Entrada' : 'Saída';
                    const origemLabel = ORIGEM_LABELS[m.origem] || m.origem;
                    // id_usuario é anulável (ON DELETE SET NULL no schema), então o
                    // nome pode vir vazio em movimentações de usuários já removidos.
                    const usuarioLabel = m.nome_usuario || 'Usuário removido';
                    return `
          <div class="hydro-detail-row hydro-mov-row">
            <span class="hydro-mov-info">
              <strong class="hydro-mov-when">${formatDateTime(m.data_movimentacao)}</strong>
              <span class="hydro-mov-meta">${escapeHtml(origemLabel)} · ${escapeHtml(usuarioLabel)}</span>
            </span>
            <span class="hydro-badge ${m.tipo === 'entrada' ? 'hydro-badge-ok' : 'hydro-badge-critical'}">${tipoLabel} · ${formatQuantity(m.quantidade, p.unit)}</span>
          </div>`;
                })
                .join('');
        } catch (err) {
            modalBody.innerHTML = `<p class="hydro-detail-row"><span>${escapeHtml(err.message)}</span></p>`;
        }
    }

    /* ---- Excluir produto (RF02, RN03, RN20) ---- */
    function openDeleteModal(id) {
        const p = products.find((x) => x.id === id);
        if (!p) return;

        openModal({
            title: 'Confirmar exclusão',
            bodyHtml: `<p>Tem certeza de que deseja excluir o produto <strong>${escapeHtml(p.name)}</strong>? Se ele já tiver vendas registradas, será apenas inativado, preservando o histórico (RN03).</p>`,
            footerHtml: `
        <button class="hydro-btn hydro-btn-outline hydro-btn-sm" id="hydroModalCancelBtn">Cancelar</button>
        <button class="hydro-btn hydro-btn-danger hydro-btn-sm" id="hydroModalConfirmBtn">Excluir</button>
      `,
        });

        document.getElementById('hydroModalCancelBtn').addEventListener('click', closeModal);
        document.getElementById('hydroModalConfirmBtn').addEventListener('click', async () => {
            const confirmBtn = document.getElementById('hydroModalConfirmBtn');
            confirmBtn.disabled = true;

            if (usingRealApi) {
                try {
                    const { inativado } = await window.hydraApi(`/produtos/${p.id}`, { method: 'DELETE' });
                    // Inativado continua na lista, com a etiqueta "Inativo",
                    // igual ao que a tela mostra depois de recarregar.
                    if (inativado) p.status = 'inativo';
                    else products = products.filter((x) => x.id !== p.id);
                    closeModal();
                    refreshAll();
                    showToast(inativado ? `"${p.name}" já tinha vendas registradas e foi inativado` : `"${p.name}" removido`);
                } catch (err) {
                    showToast(err.message);
                    confirmBtn.disabled = false;
                }
                return;
            }

            products = products.filter((x) => x.id !== p.id);
            closeModal();
            refreshAll();
            showToast(`"${p.name}" removido`);
        });
    }

    /* ---- Entrada / Saída modal (global) ---- */
    function openMovementModal(type) {
        const isEntrada = type === 'entrada';
        const options = products
            .filter((p) => p.status !== 'inativo')
            .map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${formatQuantity(p.quantity, p.unit)})</option>`)
            .join('');

        openModal({
            title: isEntrada ? 'Entrada de estoque' : 'Saída de estoque',
            bodyHtml: `
        <div class="hydro-form-group">
          <label for="hydroMoveProduct">Produto</label>
          <select id="hydroMoveProduct">${options}</select>
        </div>
        <div class="hydro-form-group">
          <label for="hydroMoveQty">Quantidade</label>
          <input type="number" id="hydroMoveQty" min="1" value="10">
        </div>
      `,
            footerHtml: `
        <button class="hydro-btn hydro-btn-outline hydro-btn-sm" id="hydroModalCancelBtn">Cancelar</button>
        <button class="hydro-btn ${isEntrada ? 'hydro-btn-primary' : 'hydro-btn-danger'} hydro-btn-sm" id="hydroModalConfirmBtn">Confirmar ${isEntrada ? 'entrada' : 'saída'}</button>
      `,
        });

        document.getElementById('hydroModalCancelBtn').addEventListener('click', closeModal);
        document.getElementById('hydroModalConfirmBtn').addEventListener('click', async () => {
            const productId = Number(document.getElementById('hydroMoveProduct').value);
            const qty = Math.max(1, Number(document.getElementById('hydroMoveQty').value) || 0);
            const p = products.find((x) => x.id === productId);
            if (!p) return;

            if (!isEntrada && qty > p.quantity) {
                showToast('Quantidade maior que o estoque disponível');
                return;
            }

            if (usingRealApi) {
                const confirmBtn = document.getElementById('hydroModalConfirmBtn');
                confirmBtn.disabled = true;
                try {
                    const { produto } = await window.hydraApi('/estoque/movimentacoes', {
                        method: 'POST',
                        body: { id_produto: p.id, tipo: isEntrada ? 'entrada' : 'saida', quantidade: qty },
                    });
                    Object.assign(p, mapApiProduct(produto));
                } catch (err) {
                    showToast(err.message);
                    confirmBtn.disabled = false;
                    return;
                }
            } else if (isEntrada) {
                p.quantity += qty;
            } else {
                p.quantity -= qty;
            }

            closeModal();
            refreshAll();
            showToast(isEntrada ? `Entrada registrada para "${p.name}"` : `Saída registrada para "${p.name}"`);
            // Uma saída pode criar um alerta (esgotado, abaixo do mínimo):
            // confere já, para o pop-up de alerta (notificacoes.js) avisar.
            if (usingRealApi && window.hydraVerificarAlertas) window.hydraVerificarAlertas();
        });
    }

    /* ================= Toast ================= */
    let toastTimer = null;
    function showToast(message) {
        const toast = document.getElementById('hydroToast');
        toast.textContent = message;
        toast.classList.add('hydro-show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('hydro-show'), 2600);
    }

    /* ================= Refresh orchestration ================= */
    function refreshAll() {
        renderCategoryOptions();
        renderTable();
    }

    /* ================= Wiring: filters, search, buttons ================= */
    const searchInputEl = document.getElementById('hydroSearchInput');

    searchInputEl.addEventListener('input', (e) => {
        state.search = e.target.value.trim().toLowerCase();
        state.page = 1;
        renderTable();
    });

    /* Sugestões de produto enquanto digita (js/sugestoes-busca.js). A
       tabela já filtra a cada tecla; a lista mostra os produtos que
       combinam, com categoria e saldo, e escolher um deixa a tabela só
       com ele. Também acha pelo código de barras. */
    if (window.hydraSugestoesBusca) {
        window.hydraSugestoesBusca(searchInputEl, {
            buscar: (termo) => window.hydraSugestoesBusca
                .filtrar(products, termo, { nome: (p) => p.name, codigos: (p) => [p.barcode] })
                .map((p) => ({
                    titulo: p.name,
                    detalhe: `${p.category ? `${p.category} · ` : ''}${formatQuantity(p.quantity, p.unit)} em estoque`,
                    selo: p.status === 'inativo' ? 'inativo' : '',
                })),
            aoEscolher(item) {
                searchInputEl.value = item.titulo;
                searchInputEl.dispatchEvent(new Event('input', { bubbles: true }));
            },
        });
    }

    /* O Relatório manda o termo pela URL (?busca=) ao clicar em "Ver produto"
       nos alertas de estoque e validade — aqui a tela já abre filtrada. */
    const buscaDaUrl = new URLSearchParams(window.location.search).get('busca');
    if (buscaDaUrl) {
        searchInputEl.value = buscaDaUrl;
        state.search = buscaDaUrl.trim().toLowerCase();
    }

    document.getElementById('hydroFilterCategoria').addEventListener('change', (e) => {
        state.category = e.target.value;
        state.page = 1;
        renderTable();
    });

    document.getElementById('hydroFilterStatus').addEventListener('change', (e) => {
        state.status = e.target.value;
        state.page = 1;
        renderTable();
    });

    document.getElementById('hydroFilterValidade').addEventListener('change', (e) => {
        state.validade = e.target.value;
        state.page = 1;
        renderTable();
    });

    document.getElementById('hydroBtnNovoProduto').addEventListener('click', () => { window.location.href = 'produtos.html'; });
    document.getElementById('hydroBtnEntrada').addEventListener('click', () => openMovementModal('entrada'));
    document.getElementById('hydroBtnSaida').addEventListener('click', () => openMovementModal('saida'));

    /* ================= Sidebar nav (cosmético, demo de página única) ================= */
    document.querySelectorAll('.hydro-menu a[data-view]').forEach((link) => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            if (link.dataset.view === 'sair') {
                window.hydraApi('/auth/logout', { method: 'POST' }).finally(() => {
                    window.location.href = 'login.html';
                });
                return;
            }
            document.querySelectorAll('.hydro-menu a').forEach((a) => a.classList.remove('hydro-active'));
            link.classList.add('hydro-active');
            closeSidebar();
            if (link.dataset.view !== 'estoque') {
                showToast('Esta é uma demonstração — apenas as telas de Estoque, Equipe e Configurações estão implementadas');
            }
        });
    });

    /* ================= Erro no campo do formulário de edição =================
       O back-end devolve "campo" junto do erro de validação; aqui o input
       correspondente ganha destaque e a mensagem aparece logo abaixo dele,
       em vez de só um toast genérico sem dizer onde está o problema (QA 008). */
    const CAMPO_PARA_INPUT = {
        nome: 'hydroEditName',
        categoria: 'hydroEditCategory',
        preco_venda: 'hydroEditSalePrice',
        codigo_barras: 'hydroEditBarcode',
        estoque_minimo: 'hydroEditMin',
        validade: 'hydroEditValidade',
    };

    function limparErrosDeCampo() {
        document.querySelectorAll('.hydro-field-error').forEach((el) => el.remove());
        document.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
            el.removeAttribute('aria-invalid');
            el.style.borderColor = '';
        });
    }

    function marcarErroDeCampo(campo, mensagem) {
        const input = campo && document.getElementById(CAMPO_PARA_INPUT[campo]);
        if (!input) return;
        input.setAttribute('aria-invalid', 'true');
        input.style.borderColor = '#d93636';
        const msg = document.createElement('small');
        msg.className = 'hydro-field-error';
        msg.id = input.id + 'Erro';
        msg.style.cssText = 'display:block;color:#d93636;margin-top:4px;font-size:12px;';
        msg.textContent = mensagem;
        input.setAttribute('aria-describedby', msg.id);
        // Campo com "R$" ou com o botão da câmera ao lado: a mensagem vai
        // abaixo da linha inteira, não espremida ao lado do campo.
        const linha = input.closest('.hydro-edit-prefixo, .hydro-barcode-input-row') || input;
        linha.insertAdjacentElement('afterend', msg);
        input.focus();
    }

    /* ================= Guarda de sessão + carga de produtos =================
       Visitantes não autenticados (demo pública) continuam vendo a tela com o
       catálogo de demonstração local (RF02: produtos reais exigem login). */
    (async function initAuthAndProducts() {
        if (!window.hydraApi) {
            products = seedProducts();
            refreshAll();
            return;
        }

        /* Produtos saem junto com a sessão, e não depois dela: as duas
           chamadas rodam em paralelo. O catch vazio só evita o aviso de
           Promise rejeitada sem tratamento quando o visitante não chega a
           esperá-la; o erro real é tratado no await mais abaixo. */
        const produtosPromise = window.hydraApi('/produtos');
        produtosPromise.catch(() => {});

        let usuario;
        try {
            ({ usuario } = await window.hydraSessao());
        } catch (err) {
            // Só quem não está logado (401) vê o catálogo de demonstração.
            // Outra falha (rede, servidor) mostrava esses produtos inventados
            // a um usuário logado, como se fossem os da loja.
            if (!window.hydraEhVisitante(err)) {
                window.hydraAvisoFalhaSessao(err);
                aplicarBotoesPorPermissao(); // sem permissões carregadas: esconde Novo produto/Entrada/Saída
                products = [];
                refreshAll();
                return;
            }
            products = seedProducts();
            refreshAll();
            return;
        }

        usuarioPermissoes = usuario.permissoes || [];
        const nameEl = document.getElementById('hydroUserName');
        if (nameEl) nameEl.textContent = (usuario.nome || '').split(' ')[0];
        window.hydraAplicarMenuPorPermissao(usuario);
        // Quem não pode nem consultar o estoque não tem o que ver aqui.
        if (!window.hydraGuardaDeTela(usuario, ['estoque.consultar'])) return;
        aplicarBotoesPorPermissao();

        try {
            const { produtos } = await produtosPromise;
            products = produtos.map(mapApiProduct);
            usingRealApi = true;
        } catch (err) {
            /* O usuário está autenticado e passou pela guarda, então um erro
               aqui é falha de rede ou do servidor — NÃO é falta de permissão.
               Cair no catálogo de demonstração mostraria produtos inventados
               como se fossem os da loja, e o estoquista tomaria decisão de
               compra em cima deles. Melhor a tela vazia com o aviso. */
            products = [];
            showToast('Não foi possível carregar os produtos. Recarregue a página.');
        }
        refreshAll();
    })();

    /* Ver detalhes e histórico são leitura e ficam para todo mundo que
       chegou até aqui; editar e excluir exigem "produtos.gerenciar". O
       visitante da demo pública (sem permissão nenhuma carregada) continua
       com os botões, porque ali nada chega ao banco. */
    function podeGerenciarProdutos() {
        return !usingRealApi || usuarioPermissoes.includes('produtos.gerenciar');
    }

    /* Botões de ação conforme o cargo: "Consultar Estoque" sozinho dá uma
       tela de leitura, sem cadastrar produto nem lançar movimentação. */
    function aplicarBotoesPorPermissao() {
        const podeCadastrar = usuarioPermissoes.includes('produtos.gerenciar');
        const podeLancar = usuarioPermissoes.includes('estoque.lancar');
        document.getElementById('hydroBtnNovoProduto').hidden = !podeCadastrar;
        document.getElementById('hydroBtnEntrada').hidden = !podeLancar;
        document.getElementById('hydroBtnSaida').hidden = !podeLancar;
    }

    /* ================= Mobile sidebar ================= */
    // Abrir/fechar, fundo escuro, Esc e aria-expanded ficam em
    // window.hydraMenuLateral (api.js), igual em todas as telas.
    function closeSidebar() {
        if (window.hydraMenuLateral) window.hydraMenuLateral().fechar();
    }
})();