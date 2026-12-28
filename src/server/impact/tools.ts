import { compareResourceImpact } from "./index.ts";
const measurement={
 type:"object",additionalProperties:false,
 properties:{label:{type:"string"},cost:{anyOf:[{type:"number",minimum:0},{type:"null"}]},minutes:{anyOf:[{type:"integer",minimum:0},{type:"null"}]}},
 required:["label","cost","minutes"]
};
export const impactTools=[{
 name:"compare_resource_impact",description:"Read-only comparison of a user-selected baseline and user-provided estimate or self-reported measurement. Never invent an observed saving or write personal data.",parameters:{
 type:"object",additionalProperties:false,properties:{planId:{type:"string"},currency:{type:"string",pattern:"^[A-Z]{3}$"},baseline:measurement,comparison:measurement,
 basis:{type:"string",enum:["estimated","user_recorded","unknown"]}},required:["currency","baseline","comparison","basis"]
 }
}] as const;
export function executeImpactTool(input:unknown){return compareResourceImpact(input);}
