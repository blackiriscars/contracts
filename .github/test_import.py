from playwright.sync_api import sync_playwright
from reportlab.pdfgen.canvas import Canvas
from PIL import Image,ImageDraw,ImageFont
import io,base64
from pathlib import Path
import re
def check_editor(page, root, script, stamp):
 page.route(root, lambda route: route.fulfill(content_type='text/html',body='<body></body>'))
 page.goto(root)
 # Isolated rendering fixture, with no Firebase connection or production records.
 page.set_content('<body>'+stamp+'</body>')
 page.add_script_tag(content=script)
 page.evaluate("""() => {
 const owner={uid:'sample'};
 const sync=(fromCache,pending,user)=>syncAgencyEditor({metadata:{fromCache,hasPendingWrites:pending}},owner,user);
 sync(true,false,owner);sync(false,true,owner);sync(false,false,{uid:'other'});
 if(document.querySelector('iframe')) throw Error('Unverified session');
 bindStampButton({metadata:{fromCache:false,hasPendingWrites:false}},owner,{currentUser:owner});
 }""")
 page.get_by_text('Tampon externe',exact=True).click()
 assert page.url==root
 assert page.locator('#agency-editor').count()==1
 editor=page.frame_locator('#agency-editor')
 buf=io.BytesIO()
 pdf=Canvas(buf)
 pdf.drawString(100,600,'SAMPLE ONLY')
 pdf.save()
 editor.locator('#drop').wait_for()
 next(f for f in page.frames if f.parent_frame).wait_for_load_state('load')
 editor.locator('#file').set_input_files({'name':'test.pdf','mimeType':'application/pdf','buffer':buf.getvalue()})
 editor.locator('#place').click(timeout=12000)
 assert editor.locator('#seal').is_visible()
 with page.expect_download(timeout=15000) as download:
  editor.locator('#save').click()
 data=download.value.path().read_bytes()
 assert data.startswith(b'%PDF') and len(data)>len(buf.getvalue())
 editor.get_by_text('← Mes contrats').click()
 assert page.locator('#agency-editor').count()==0
 page.locator('#external-stamp').click()
 assert page.locator('#agency-editor').count()==1
 page.evaluate('syncAgencyEditor(null)')
 assert page.locator('#agency-editor').count()==0
 print('Editor loading, placement, PDF export and access removal passed')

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
   const {scan}=await import('./assets/scanner-agency2.js');
   let result=[],ctrl=new AbortController();
   try {await scan([new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'sample.pdf',{type:'application/pdf'})],ctrl.signal,()=>{},p=>result.push(p.text),(i,p)=>{if(p)result[i]=p.text},()=>0);return result}finally{ctrl.abort()}
  }""",base64.b64encode(buf.getvalue()).decode()))
  assert 'TESTEXAMPLE' in ' '.join(results), 'Sample PDF not recognized'
  print('Passed scan=',scan)

 html=Path('index.html').read_text()
 script=Path(re.search(r'assets/index-[\w-]+\.js',html)[0]).read_text()
 helper=script[script.rindex('function syncAgencyEditor('):]
 stamp=re.search(r'<div id="agency-stamp">.*?</div>',html,re.S)[0]
 stamp+=re.search(r'<a id="external-stamp".*?</a>',html)[0]
 check_editor(b.new_page(),'http://127.0.0.1:8181/',helper,stamp)
