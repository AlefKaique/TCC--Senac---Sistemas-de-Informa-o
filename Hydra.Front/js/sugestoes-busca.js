/**
 * Sugestões de produto enquanto se digita num campo de busca.
 *
 * Usado nas buscas de produto do Estoque, do Caixa e do Relatório, para as
 * três terem o mesmo comportamento e a mesma aparência. Cada tela diz de
 * onde vêm as sugestões (lista já carregada ou a API) e o que fazer quando
 * uma é escolhida:
 *
 *   window.hydraSugestoesBusca(input, {
 *     buscar(termo)    -> itens ou Promise de itens:
 *                         { titulo, detalhe?, selo?, desabilitado?, dado? }
 *                         (null: nenhuma lista para este texto)
 *     aoEscolher(item) -> chamado com o item clicado ou escolhido no teclado
 *     rotulo           -> nome da lista para o leitor de tela
 *     vazio            -> texto quando nada combina (null: não mostra a lista)
 *     espera           -> ms depois da última tecla (padrão 150)
 *     minimo           -> caracteres mínimos para sugerir (padrão 1)
 *   })
 *
 * Teclado: setas percorrem a lista, Enter escolhe a sugestão marcada e Esc
 * fecha. Enter SEM sugestão marcada segue para a tela (o Caixa usa isso
 * para o código de barras lido pela câmera ou pelo leitor USB). Os eventos
 * de teclado são ouvidos na fase de captura, antes dos da própria tela,
 * para a tecla consumida aqui não ser tratada duas vezes.
 */
(function () {
    'use strict';

    let contador = 0;

    function escapeHtml(valor) {
        return String(valor == null ? '' : valor)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function semAcento(texto) {
        return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
    }

    /** Título com o trecho digitado em destaque (ignora acento e maiúscula). */
    function comDestaque(titulo, termo) {
        const posicao = semAcento(titulo).indexOf(semAcento(termo));
        if (!termo || posicao < 0) return escapeHtml(titulo);
        return escapeHtml(titulo.slice(0, posicao))
            + `<mark>${escapeHtml(titulo.slice(posicao, posicao + termo.length))}</mark>`
            + escapeHtml(titulo.slice(posicao + termo.length));
    }

    function hydraSugestoesBusca(input, opcoes) {
        if (!input || input.hydraSugestoes) return input && input.hydraSugestoes;
        const config = Object.assign({ espera: 150, minimo: 1, vazio: 'Nenhum produto encontrado', rotulo: 'Produtos encontrados' }, opcoes);
        const id = `hydraSugestoes${++contador}`;

        // A lista fica logo abaixo do campo, dentro do mesmo contêiner.
        const caixa = input.parentElement;
        if (getComputedStyle(caixa).position === 'static') caixa.style.position = 'relative';
        const lista = document.createElement('ul');
        lista.className = 'hydra-sugestoes';
        lista.id = id;
        lista.setAttribute('role', 'listbox');
        lista.setAttribute('aria-label', config.rotulo);
        lista.hidden = true;
        caixa.appendChild(lista);

        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-autocomplete', 'list');
        input.setAttribute('aria-expanded', 'false');
        input.setAttribute('aria-controls', id);
        input.setAttribute('autocomplete', 'off');

        let itens = [];
        let ativa = -1;
        let pedido = 0;
        let timer = null;

        function fechar() {
            clearTimeout(timer);
            pedido += 1; // descarta respostas que ainda estão a caminho
            lista.hidden = true;
            lista.innerHTML = '';
            itens = [];
            ativa = -1;
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
        }

        function desenhar(termo) {
            if (!itens.length) {
                if (!config.vazio) {
                    fechar();
                    return;
                }
                lista.innerHTML = `<li class="hydra-sugestao-vazia" role="option" aria-disabled="true">${escapeHtml(config.vazio)}</li>`;
            } else {
                lista.innerHTML = itens.map((item, indice) => {
                    const desabilitado = Boolean(item.desabilitado);
                    return `<li class="hydra-sugestao${desabilitado ? ' is-desabilitada' : ''}" role="option" id="${id}-${indice}"`
                        + ` data-indice="${indice}" aria-selected="false"${desabilitado ? ' aria-disabled="true"' : ''}>`
                        + `<span class="hydra-sugestao-titulo">${comDestaque(String(item.titulo || ''), termo)}</span>`
                        + (item.detalhe || item.selo
                            ? `<span class="hydra-sugestao-detalhe">${escapeHtml(item.detalhe || '')}`
                                + `${item.selo ? ` <span class="hydra-sugestao-selo">${escapeHtml(item.selo)}</span>` : ''}</span>`
                            : '')
                        + '</li>';
                }).join('');
            }
            ativa = -1;
            lista.hidden = false;
            input.setAttribute('aria-expanded', 'true');
            input.removeAttribute('aria-activedescendant');
        }

        async function atualizar() {
            const termo = input.value.trim();
            const meu = ++pedido;
            if (termo.length < config.minimo) {
                fechar();
                return;
            }
            try {
                const resultado = await config.buscar(termo);
                // Só vale a última resposta, e só com o campo ainda em foco.
                if (meu !== pedido || document.activeElement !== input) return;
                // null: a tela não quer sugestões para este texto (nem o "vazio").
                if (resultado === null) {
                    fechar();
                    return;
                }
                itens = Array.isArray(resultado) ? resultado : [];
                desenhar(termo);
            } catch (erro) {
                if (meu === pedido) fechar();
            }
        }

        function marcar(indice) {
            ativa = indice;
            lista.querySelectorAll('.hydra-sugestao').forEach((li, i) => {
                const marcada = i === indice;
                li.classList.toggle('is-ativa', marcada);
                li.setAttribute('aria-selected', String(marcada));
                if (marcada) li.scrollIntoView({ block: 'nearest' });
            });
            if (indice >= 0) input.setAttribute('aria-activedescendant', `${id}-${indice}`);
            else input.removeAttribute('aria-activedescendant');
        }

        /** Próxima sugestão escolhível na direção dada (pula as desabilitadas). */
        function proxima(direcao) {
            if (!itens.some((item) => !item.desabilitado)) return -1;
            let i = ativa;
            do {
                i = (i + direcao + itens.length) % itens.length;
            } while (itens[i].desabilitado);
            return i;
        }

        // Enquanto a tela trata a escolha (ela pode escrever no campo e
        // disparar "input" para reaproveitar o próprio filtro), a lista não
        // reabre com o nome que acabou de ser escolhido.
        let escolhendo = false;

        function escolher(indice) {
            const item = itens[indice];
            if (!item || item.desabilitado) return;
            fechar();
            escolhendo = true;
            try {
                config.aoEscolher(item);
            } finally {
                escolhendo = false;
            }
        }

        input.addEventListener('input', () => {
            if (escolhendo) return;
            clearTimeout(timer);
            timer = setTimeout(atualizar, config.espera);
        });

        input.addEventListener('keydown', (evento) => {
            const aberta = !lista.hidden;
            const consumir = () => {
                evento.preventDefault();
                evento.stopImmediatePropagation();
            };
            if (evento.key === 'ArrowDown' && aberta && itens.length) {
                consumir();
                marcar(proxima(1));
            } else if (evento.key === 'ArrowUp' && aberta && itens.length) {
                consumir();
                marcar(proxima(-1));
            } else if (evento.key === 'Enter') {
                if (aberta && ativa >= 0) {
                    consumir();
                    escolher(ativa);
                } else {
                    fechar(); // Enter sem sugestão marcada: a tela trata
                }
            } else if (evento.key === 'Escape' && aberta) {
                consumir();
                fechar();
            }
        }, true);

        // Espera um clique na lista terminar antes de fechar.
        input.addEventListener('blur', () => setTimeout(() => {
            if (document.activeElement !== input) fechar();
        }, 120));

        lista.addEventListener('mousedown', (evento) => {
            const opcao = evento.target.closest('[data-indice]');
            evento.preventDefault(); // mantém o foco no campo
            if (opcao) escolher(Number(opcao.dataset.indice));
        });

        input.hydraSugestoes = { fechar, atualizar };
        return input.hydraSugestoes;
    }

    /**
     * Filtro comum para listas já carregadas: nomes que COMEÇAM com o texto
     * vêm antes dos que só o contêm; ignora acento e maiúscula. Também
     * encontra pelos códigos informados (código de barras, PLU...).
     */
    hydraSugestoesBusca.filtrar = function filtrar(lista, termo, { nome, codigos, maximo = 8 }) {
        const chave = semAcento(termo);
        const digitos = termo.replace(/\D/g, '');
        return lista
            .map((item) => {
                const n = semAcento(nome(item));
                const posicao = n.indexOf(chave);
                const porCodigo = digitos !== '' && (codigos ? codigos(item) : [])
                    .some((codigo) => String(codigo || '').startsWith(digitos));
                if (posicao < 0 && !porCodigo) return null;
                return { item, peso: posicao === 0 ? 0 : (posicao > 0 ? 1 : 2), n };
            })
            .filter(Boolean)
            .sort((a, b) => a.peso - b.peso || a.n.localeCompare(b.n, 'pt-BR'))
            .slice(0, maximo)
            .map((resultado) => resultado.item);
    };

    window.hydraSugestoesBusca = hydraSugestoesBusca;
})();
