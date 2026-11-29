/**
 * Validação de telefone brasileiro, a mesma de Hydra\Support\Validacao::
 * erroTelefone() no back-end: DDD em uso (plano da Anatel), celular com 11
 * dígitos começando com 9, fixo com 10 dígitos começando de 2 a 5, e não
 * todos os dígitos iguais. Não existe serviço público que diga se o número
 * está ativo; esta é a checagem possível antes de salvar.
 *
 *   window.hydraTelefone.erro('(11) 43534-2534') -> mensagem ou null
 */
(function () {
    'use strict';

    const DDDS = new Set([
        11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28,
        31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49,
        51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
        71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89,
        91, 92, 93, 94, 95, 96, 97, 98, 99,
    ]);

    function erro(valor) {
        const tel = String(valor || '').replace(/\D/g, '');
        if (!tel) return 'Informe o telefone da filial.';
        if (tel.length !== 10 && tel.length !== 11) {
            return 'Telefone inválido. Use DDD + número, ex.: (11) 99999-8888 ou (11) 3333-4444.';
        }
        const ddd = Number(tel.slice(0, 2));
        if (!DDDS.has(ddd)) return `Telefone inválido: o DDD ${ddd} não existe.`;
        const numero = tel.slice(2);
        if (/^(\d)\1+$/.test(numero)) return 'Telefone inválido: o número não pode ter todos os dígitos iguais.';
        if (numero.length === 9 && numero[0] !== '9') {
            return 'Telefone inválido: celular tem 9 dígitos e começa com 9, ex.: (11) 99999-8888.';
        }
        if (numero.length === 8 && !'2345'.includes(numero[0])) {
            return 'Telefone inválido: telefone fixo tem 8 dígitos e começa de 2 a 5, ex.: (11) 3333-4444.';
        }
        return null;
    }

    window.hydraTelefone = { erro };
})();
