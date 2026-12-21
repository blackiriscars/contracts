from playwright.sync_api import sync_playwright
from reportlab.pdfgen.canvas import Canvas
from PIL import Image,ImageDraw,ImageFont
import io,base64
with sync_playwright() as p:
 b=p.chromium.launch(channel="chrome",args=['--no-sandbox'])
 page=b.new_page()
 page.on('response',lambda r: print(r.status,r.url[:100]) if r.status>=400 else None)
 page.on('pageerror',lambda e: print(str(e)[:130]))
 page.goto('http://127.0.0.1:8181/stamp.html')
 page.wait_for_url('**/?stamp')
 page.locator('#login').wait_for(state='visible')
 assert page.locator('#agency-editor').count()==0
 page.goto('http://127.0.0.1:8181/')
 for scan in [False,True]:
  buf=io.BytesIO()
  if scan:
   im=Image.new('RGB',(1400,800),'white')
   ImageDraw.Draw(im).text((90,120),'PERMIS DE CONDUIRE\nNOM TESTEXAMPLE\nPRENOM SAMIR',font=ImageFont.truetype('DejaVuSans.ttf',55),fill='black',spacing=50)
   im.save(buf,'PDF')
  else:
   c=Canvas(buf)
   c.drawString(40,700,'NOM TESTEXAMPLE PRENOM SAMIR '+ 'DOCUMENT TEST '*10)
   c.save()
  results=(page.evaluate("""async data=>{
   const {scan}=await import('./assets/scanner-DNN_N6Db.js');
   let result=[],ctrl=new AbortController();
   try {await scan([new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'sample.pdf',{type:'application/pdf'})],ctrl.signal,()=>{},p=>result.push(p.text),(i,p)=>{if(p)result[i]=p.text},()=>0);return result}finally{ctrl.abort()}
  }""",base64.b64encode(buf.getvalue()).decode()))
  assert 'TESTEXAMPLE' in ' '.join(results), 'Sample PDF not recognized'
  print('Passed scan=',scan)
