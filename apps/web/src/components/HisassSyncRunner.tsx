"use client";
import { useEffect } from "react";
import { loadBridgeConfig, syncHisass } from "@/lib/hisassBridge";
import { loadInvoices } from "@/lib/invoiceStore";
import { isDemoMode } from "@/lib/settingsStore";
import { loadRepMode } from "@/lib/repDeviceTransfer";

export function HisassSyncRunner(){
 useEffect(()=>{
  let busy=false,stopped=false;
  async function run(){if(busy||stopped||isDemoMode()||loadRepMode())return;const c=loadBridgeConfig();if(!c)return;busy=true;try{await syncHisass(loadInvoices(),c)}catch{/* never interrupt sale or local sync */}finally{busy=false}}
  const timer=window.setInterval(()=>void run(),15000);
  const focus=()=>void run();window.addEventListener("online",focus);window.addEventListener("hisass-config",focus);
  void run();return()=>{stopped=true;window.clearInterval(timer);window.removeEventListener("online",focus);window.removeEventListener("hisass-config",focus)}
 },[]);return null
}
