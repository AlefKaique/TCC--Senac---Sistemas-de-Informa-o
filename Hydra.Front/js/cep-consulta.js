/**
 * Consulta de CEP: ViaCEP (https://viacep.com.br/ws/{cep}/json/) e, como
 * reserva, BrasilAPI (https://brasilapi.com.br/api/cep/v1/{cep}).
 *
 * Usado no cadastro de filial e no assistente da primeira filial para
 * recusar CEP que não existe e preencher Endereço, Cidade e Estado.
 * Os dois domínios estão liberados no CSP (connect-src) do .htaccess.
 *
 * Por que duas fontes: a BrasilAPI de CEP só repassa a consulta para outros
 * serviços e, quando eles falham, responde 404 até para CEP que existe. Por
 * isso o "não encontrado" só vale quando o ViaCEP diz que o CEP não existe
 * e a BrasilAPI também não o acha.
 *
 * Os erros de consulta trazem `codigo`:
 *   'nao_encontrado' → o CEP não existe (bloqueia o salvamento);
 *   'indisponivel'   → nenhuma fonte respondeu direito (só avisa).
 */
(function () {
    'use strict';

    function normalizar(valor) {
        return String(valor || '').replace(/\D/g, '').slice(0, 8);
    }

    function mascarar(valor) {
        const d = normalizar(valor);
        return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
    }

    function validoLocal(valor) {
        const cep = String(valor || '').replace(/\D/g, '');
        return /^\d{8}$/.test(cep) && !/^(\d)\1{7}$/.test(cep);
    }

    function falha(mensagem, codigo) {
        const erro = new Error(mensagem);
        erro.codigo = codigo;
        return erro;
    }

    const texto = (v) => String(v || '').trim();

    /** GET com tempo-limite; devolve { status, dados } ou null se a rede falhar. */
    async function buscarJson(url, tempoMs) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), tempoMs);
        try {
            const resposta = await fetch(url, {
                headers: { Accept: 'application/json' },
                signal: controller.signal,
            });
            let dados = null;
            try {
                dados = await resposta.json();
            } catch {
                dados = null;
            }
            return { status: resposta.status, ok: resposta.ok, dados };
        } catch {
            return null; // rede fora, CSP ou tempo esgotado
        } finally {
            clearTimeout(timeout);
        }
    }

    /** ViaCEP: { endereco } se achou, 'nao_encontrado' se diz que não existe, null se falhou. */
    async function viaCep(cep) {
        const r = await buscarJson(`https://viacep.com.br/ws/${cep}/json/`, 6000);
        if (!r || !r.ok || !r.dados) return null;
        // CEP com formato certo que não existe: 200 com { "erro": true }.
        if (r.dados.erro) return 'nao_encontrado';
        if (normalizar(r.dados.cep) !== cep) return null;
        return {
            endereco: {
                cep,
                logradouro: texto(r.dados.logradouro),
                bairro: texto(r.dados.bairro),
                cidade: texto(r.dados.localidade),
                uf: texto(r.dados.uf).toUpperCase(),
            },
        };
    }

    /** BrasilAPI: { endereco } se achou, null nos demais casos (o 404 dela é ambíguo). */
    async function brasilApi(cep) {
        const r = await buscarJson(`https://brasilapi.com.br/api/cep/v1/${cep}`, 6000);
        if (!r || !r.ok || !r.dados || normalizar(r.dados.cep) !== cep) return null;
        return {
            endereco: {
                cep,
                logradouro: texto(r.dados.street),
                bairro: texto(r.dados.neighborhood),
                cidade: texto(r.dados.city),
                uf: texto(r.dados.state).toUpperCase(),
            },
        };
    }

    async function consultar(valor) {
        const cep = normalizar(valor);
        if (!validoLocal(cep)) {
            throw falha('CEP inválido. Use 8 números, ex.: 01310-100.', 'invalido');
        }

        const principal = await viaCep(cep);
        if (principal && principal.endereco) return principal.endereco;

        const reserva = await brasilApi(cep);
        if (reserva) return reserva.endereco;

        if (principal === 'nao_encontrado') {
            throw falha('CEP não encontrado. Confira os números.', 'nao_encontrado');
        }
        throw falha('Não foi possível consultar o CEP agora. Confira o endereço à mão.', 'indisponivel');
    }

    /* Consultas em andamento, por CEP: o "input" ao completar 8 dígitos, o
       blur e o salvar esperam a mesma requisição em vez de repeti-la. */
    const emAndamento = new Map();

    function consultarCompartilhado(valor) {
        const cep = normalizar(valor);
        if (emAndamento.has(cep)) return emAndamento.get(cep);
        const consulta = consultar(cep).finally(() => emAndamento.delete(cep));
        emAndamento.set(cep, consulta);
        return consulta;
    }

    /**
     * Liga a consulta e o preenchimento automático a um formulário.
     *
     * campos: { cep, endereco, cidade, estado } (estado é um <select>)
     * status: elemento da linha de situação do CEP (data-status erro|sucesso)
     *
     * Devolve { verificar, marcarComoVerificado, mostrarErro }:
     *   verificar() → resolve se o CEP pode ser salvo (vazio, encontrado ou
     *                 API indisponível); rejeita com a mensagem se o formato
     *                 for inválido ou o CEP não existir.
     *   marcarComoVerificado() → o CEP atual já é confiável (ex.: carregado
     *                 de uma filial salva) e não deve ser consultado de novo.
     */
    function ligarFormulario(campos, status) {
        let cepVerificado = null;
        let enderecoAutoPreenchido = null;

        function situacao(texto, estado) {
            status.textContent = texto || '';
            if (estado) status.dataset.status = estado;
            else delete status.dataset.status;
        }

        function marcarInvalido(invalido) {
            if (invalido) campos.cep.setAttribute('aria-invalid', 'true');
            else campos.cep.removeAttribute('aria-invalid');
        }

        function mostrarErro(mensagem) {
            marcarInvalido(Boolean(mensagem));
            situacao(mensagem || '', mensagem ? 'erro' : '');
        }

        function escolherUf(uf) {
            if (!uf) return;
            if (!Array.from(campos.estado.options).some((o) => o.value === uf)) {
                campos.estado.add(new Option(uf, uf));
            }
            campos.estado.value = uf;
        }

        /** Preenche os campos; devolve { preenchido, cursor } do Endereço. */
        function aplicarEndereco(dados) {
            if (dados.cidade) campos.cidade.value = dados.cidade;
            escolherUf(dados.uf);

            // CEP genérico (cidade inteira) não traz rua nem bairro.
            if (!dados.logradouro && !dados.bairro) return { preenchido: false };

            // Só sobrescreve o endereço vazio ou o que nós mesmos colocamos.
            const atual = campos.endereco.value.trim();
            if (atual && atual !== enderecoAutoPreenchido) return { preenchido: false };

            // "Rua, número, bairro": deixa o espaço do número e põe o cursor nele.
            let valor;
            let cursor;
            if (dados.logradouro) {
                const inicio = `${dados.logradouro}, `;
                valor = dados.bairro ? `${inicio}, ${dados.bairro}` : inicio;
                cursor = inicio.length;
            } else {
                valor = dados.bairro;
                cursor = 0;
            }
            campos.endereco.value = valor;
            enderecoAutoPreenchido = valor.trim();
            return { preenchido: true, cursor };
        }

        async function verificar({ focarNumero = false } = {}) {
            const cep = normalizar(campos.cep.value);
            if (!cep) {
                cepVerificado = null;
                mostrarErro('');
                return;
            }
            if (!validoLocal(cep)) {
                throw new Error('CEP inválido. Use 8 números, ex.: 01310-100.');
            }
            if (cepVerificado === cep) return;

            marcarInvalido(false);
            situacao('Consultando CEP…');
            let dados;
            try {
                dados = await consultarCompartilhado(cep);
            } catch (erro) {
                if (erro.codigo === 'indisponivel') {
                    // API fora do ar não impede salvar: o CEP é opcional.
                    situacao(erro.message, '');
                    return;
                }
                throw erro;
            }
            // A pessoa mudou o CEP enquanto a consulta corria.
            if (normalizar(campos.cep.value) !== cep) return;

            cepVerificado = cep;
            const resultado = aplicarEndereco(dados);
            if (resultado.preenchido) {
                situacao('Endereço preenchido pelo CEP. Confira e complete com o número.', 'sucesso');
                if (focarNumero) {
                    campos.endereco.focus();
                    campos.endereco.setSelectionRange(resultado.cursor, resultado.cursor);
                }
            } else {
                situacao(`CEP encontrado: ${[dados.cidade, dados.uf].filter(Boolean).join(' - ')}.`, 'sucesso');
            }
        }

        function consultarAgora(focarNumero) {
            verificar({ focarNumero }).catch((erro) => mostrarErro(erro.message));
        }

        campos.cep.addEventListener('input', () => {
            campos.cep.value = mascarar(campos.cep.value);
            const cep = normalizar(campos.cep.value);
            if (cep !== cepVerificado) {
                cepVerificado = null;
                mostrarErro('');
            }
            if (cep.length === 8) consultarAgora(true);
        });
        campos.cep.addEventListener('blur', () => {
            // Campo incompleto ao sair: o aviso vem ao salvar/avançar.
            if (normalizar(campos.cep.value).length === 8) consultarAgora(false);
        });

        return {
            verificar,
            mostrarErro,
            marcarComoVerificado() {
                const cep = normalizar(campos.cep.value);
                cepVerificado = cep || null;
                enderecoAutoPreenchido = null;
            },
        };
    }

    window.hydraCep = {
        normalizar,
        mascarar,
        validoLocal,
        consultar: consultarCompartilhado,
        ligarFormulario,
    };
})();
