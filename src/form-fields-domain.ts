import { isRealCalendarDate } from "./visit-domain";
import type { AnswerType } from "./form-fields-model";

export type ExtraFieldDefinition = { key:string; label:string; answerType:AnswerType; required:boolean; active:boolean };
/** Campo do sistema que a Empresa pode tornar obrigatório (Observação, Concorrente, Preço do concorrente): se está ativo e obrigatório, precisa vir preenchido. */
export function missingRequiredCore(fields:Array<{key:string;label:string;required:boolean;active:boolean;locked:boolean;adjustable?:boolean}>, values:Record<string,unknown>):string[] {
  return fields
    .filter((field) => field.locked && field.adjustable && field.active && field.required)
    .filter((field) => { const value=values[field.key]; return value===undefined||value===null||(typeof value==="string"&&!value.trim()); })
    .map((field) => `Preencha ${field.label}`);
}

export type ExtraAnswer = { key:string; label:string; answerType:"text"|"number"|"date"|"yes_no"; value:string|number|boolean };

export function validateExtraAnswers(fields:ExtraFieldDefinition[], raw:unknown):{answers:ExtraAnswer[];errors:string[]} {
  const errors:string[]=[];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {answers:[],errors:["Respostas extras inválidas"]};
  const input=raw as Record<string,unknown>;
  const allowed=new Map(fields.filter((field) => field.active).map((field) => [field.key,field]));
  for (const key of Object.keys(input)) if (!allowed.has(key)) errors.push(`Campo extra não reconhecido: ${key.slice(0,50)}`);
  const answers:ExtraAnswer[]=[];
  for (const field of allowed.values()) {
    const value=input[field.key];
    if (value===undefined||value===null||value==="") {if(field.required)errors.push(`Preencha ${field.label}`);continue;}
    if (field.answerType==="text") {
      if(typeof value!=="string"||value.trim().length>500||!value.trim()) errors.push(`${field.label}: informe até 500 caracteres`);
      else answers.push({key:field.key,label:field.label,answerType:"text",value:value.trim()});
    } else if(field.answerType==="date") {
      if(typeof value!=="string"||!isRealCalendarDate(value))errors.push(`${field.label}: data inválida`);
      else answers.push({key:field.key,label:field.label,answerType:"date",value});
    } else if(field.answerType==="number") {
      if(typeof value!=="number"||!Number.isFinite(value))errors.push(`${field.label}: número inválido`);
      else answers.push({key:field.key,label:field.label,answerType:"number",value});
    } else if(field.answerType==="yes_no") {
      if(typeof value!=="boolean")errors.push(`${field.label}: escolha sim ou não`);
      else answers.push({key:field.key,label:field.label,answerType:"yes_no",value});
    } else errors.push(`${field.label}: tipo inválido`);
  }
  return {answers,errors};
}
