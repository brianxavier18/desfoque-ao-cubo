import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { isValidCPF, isValidCNPJ, findSensitiveMatches } = require("../detectors.js");

test("isValidCPF aceita CPFs válidos e rejeita inválidos/repetidos", () => {
  assert.equal(isValidCPF("123.456.789-09"), true);
  assert.equal(isValidCPF("12345678909"), true);
  assert.equal(isValidCPF("123.456.789-00"), false);
  assert.equal(isValidCPF("111.111.111-11"), false);
  assert.equal(isValidCPF("1234567890"), false);
});

test("isValidCNPJ aceita CNPJs válidos e rejeita inválidos/repetidos", () => {
  assert.equal(isValidCNPJ("11.222.333/0001-81"), true);
  assert.equal(isValidCNPJ("11222333000181"), true);
  assert.equal(isValidCNPJ("11.222.333/0001-80"), false);
  assert.equal(isValidCNPJ("00.000.000/0000-00"), false);
});

test("findSensitiveMatches detecta todos os tipos e ignora CPF/CNPJ inválidos", () => {
  const sample = [
    "CPF 123.456.789-09 e inválido 999.999.999-99,",
    "CNPJ 11.222.333/0001-81,",
    "Valor R$ 1.234,56 e R$-12,30,",
    "contato@estoke.com.br,",
    "Tel +55 (11) 98765-4321,",
    "Chave Pix 550e8400-e29b-41d4-a716-446655440000"
  ].join(" ");

  const matches = findSensitiveMatches(sample);
  const byType = matches.map((m) => [m.type, m.value]);

  assert.deepEqual(byType, [
    ["cpf", "123.456.789-09"],
    ["cnpj", "11.222.333/0001-81"],
    ["brl", "R$ 1.234,56"],
    ["brl", "R$-12,30"],
    ["email", "contato@estoke.com.br"],
    ["phone", "+55 (11) 98765-4321"],
    ["pix", "550e8400-e29b-41d4-a716-446655440000"]
  ]);
});

test("findSensitiveMatches respeita enabledTypes", () => {
  const sample = "CPF 123.456.789-09 valor R$ 50,00 email a@b.com.br";
  const onlyBrl = findSensitiveMatches(sample, { cpf: false, brl: true, email: false });

  assert.equal(onlyBrl.length, 1);
  assert.equal(onlyBrl[0].type, "brl");
  assert.equal(onlyBrl[0].value, "R$ 50,00");
});

test("UUID técnico sem contexto de Pix não gera falso positivo", () => {
  const logLine = "requestId=550e8400-e29b-41d4-a716-446655440000 status=200";
  assert.equal(findSensitiveMatches(logLine).length, 0);

  const withPrefix = " 550e8400-e29b-41d4-a716-446655440000";
  const matches = findSensitiveMatches(withPrefix, null, { contextPrefix: "Chave Pix aleatória:" });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].type, "pix");
});

test("CPF/CNPJ dentro de chave de acesso ou código alfanumérico não dispara", () => {
  const nfeKey = "Chave NF-e: 35261212345678909001550010000001231000001234";
  const alphaId = "IDabc12345678909xyz pedido 14/12/2026 numero 1198765432";
  assert.equal(findSensitiveMatches(nfeKey).length, 0);
  assert.equal(findSensitiveMatches(alphaId).length, 0);
});

test("CPF com contexto explícito e letra colada no final ainda é detectado", () => {
  const text = "meu CPF é 15342770726b.";
  const matches = findSensitiveMatches(text);
  assert.deepEqual(
    matches.map((m) => [m.type, m.value]),
    [["cpf", "15342770726"]]
  );

  // Sem contexto de CPF, número colado com letra continua ignorado
  assert.equal(findSensitiveMatches("codigo 15342770726b.").length, 0);
});

test("Telefones BR formatados funcionam e datas/pedidos não disparam", () => {
  const text = "Emitido em 14/12/2026 pedido 1098765432, contato (21) 3456-7890 ou 11 98765-4321";
  const matches = findSensitiveMatches(text);
  assert.deepEqual(
    matches.map((m) => [m.type, m.value]),
    [
      ["phone", "(21) 3456-7890"],
      ["phone", "11 98765-4321"]
    ]
  );
});

test("Detecta segredos/tokens de API (GitHub, OpenAI, Google, Bearer)", () => {
  const text = [
    "GITHUB=ghp_1234567890abcdef1234567890abcdef1234",
    "OPENAI=sk-proj1234567890abcdef1234567890",
    "GKEY=AIzaSyDummyKey1234567890abcdef12345",
    "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"
  ].join(" ");

  const matches = findSensitiveMatches(text);
  assert.equal(matches.length, 4);
  assert.ok(matches.every((m) => m.type === "secrets"));
});

test("Suporta termos personalizados (customTerms) com case-insensitive", () => {
  const text = "Cliente João Silva da empresa Estoke ao Cubo mora na Rua Teste.";
  const matches = findSensitiveMatches(text, null, {
    customTerms: ["joão silva", "Estoke ao Cubo"]
  });

  assert.deepEqual(
    matches.map((m) => [m.type, m.value]),
    [
      ["custom", "João Silva"],
      ["custom", "Estoke ao Cubo"]
    ]
  );
});
