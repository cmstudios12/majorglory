(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.ScannerCore=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const eventKey=d=>JSON.stringify({event:d.event,date:d.date,venue:d.venue});
function normalizeCode(value){return String(value??"").trim().toUpperCase();}
function classify(result){
 switch(result?.status){
 case 'accepted':return {tone:'good',icon:'check',kicker:'ADMISSION APPROVED',title:'Valid ticket',message:'Ticket admitted successfully. Allow entry.'};
 case 'already_used':return {tone:'bad',icon:'x',kicker:'ADMISSION DECLINED',title:'Already checked in',message:'This ticket has already been used. Do not admit again.'};
 case 'wrong_event':return {tone:'bad',icon:'x',kicker:'ADMISSION DECLINED',title:'Wrong event',message:'This ticket belongs to another event. Do not admit.'};
 case 'not_found':return {tone:'bad',icon:'x',kicker:'ADMISSION DECLINED',title:'Ticket not found',message:'No matching ticket in your account. Do not admit.'};
 default:return {tone:'warn',icon:'alert',kicker:'NOT VERIFIED',title:'Check could not be confirmed',message:'Do not admit. Check your connection and verify the ticket status.'};
 }
}
function eventStats(batches,key){const tickets=batches.filter(b=>eventKey(b)===key).flatMap(b=>b.ticket_studio_tickets||[]);const checked=tickets.filter(t=>t.checked_at);return {issued:tickets.length,admitted:checked.length,remaining:tickets.length-checked.length,checked};}
return {eventKey,normalizeCode,classify,eventStats};
});
