"use client"; import {useEffect,useState} from "react";
export default function Success(){const [msg,setMsg]=useState("Verifying Stripe TEST checkout…");
useEffect(()=>{const id=new URLSearchParams(location.search).get("session_id");
fetch(`/api/checkout/verify?session_id=${encodeURIComponent(id||"")}`).then(r=>r.json()).then(d=>setMsg(d.message||d.error||"Done")).catch(()=>setMsg("Verification failed. No real charge in test mode."));},[]);
return <main style={{maxWidth:720,margin:"60px auto",padding:24,fontFamily:"system-ui"}}><h1>Stripe TEST MODE</h1><p>{msg}</p><p><strong>No real charge happened.</strong> Test payments are not paid customers or revenue.</p><a href="/">Back to PRDForge AI</a></main>;}
