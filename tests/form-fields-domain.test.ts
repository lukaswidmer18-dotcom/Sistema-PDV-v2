import { describe, expect, it } from "vitest";
import { validateExtraAnswers } from "../src/form-fields-domain";

const fields = [
  {key:"extra_text",label:"Observação adicional",answerType:"text" as const,required:true,active:true},
  {key:"extra_number",label:"Quantidade na gôndola",answerType:"number" as const,required:false,active:true},
  {key:"extra_flag",label:"Ação necessária",answerType:"yes_no" as const,required:true,active:true},
  {key:"extra_disabled",label:"Desativado",answerType:"date" as const,required:false,active:false},
];

describe("campos extras da visita",()=>{
  it("aceita falso como resposta obrigatória e normaliza texto",()=>{
    const result=validateExtraAnswers(fields,{extra_text:"  Faltou etiqueta  ",extra_flag:false,extra_number:3});
    expect(result.errors).toEqual([]);
    expect(result.answers).toEqual([
      {key:"extra_text",label:"Observação adicional",answerType:"text",value:"Faltou etiqueta"},
      {key:"extra_number",label:"Quantidade na gôndola",answerType:"number",value:3},
      {key:"extra_flag",label:"Ação necessária",answerType:"yes_no",value:false},
    ]);
  });
  it("recusa campos desativados ou não definidos e exige obrigatórios",()=>{
    const result=validateExtraAnswers(fields,{extra_disabled:"2026-12-11",other:"x"});
    expect(result.errors).toContain("Preencha Observação adicional");
    expect(result.errors).toContain("Preencha Ação necessária");
    expect(result.errors.some((error)=>error.includes("extra_disabled"))).toBe(true);
    expect(result.errors.some((error)=>error.includes("other"))).toBe(true);
  });
  it("rejeita texto extenso, número inválido e data impossível",()=>{
    const result=validateExtraAnswers([...fields,{key:"extra_date",label:"Data",answerType:"date",required:true,active:true}],
      {extra_text:"x".repeat(501),extra_number:Infinity,extra_flag:true,extra_date:"2026-02-30"});
    expect(result.errors).toHaveLength(3);
  });
});
