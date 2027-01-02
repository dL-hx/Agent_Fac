"""Task image attachment tests against the local server fixture (offline, loopback only).

Run from the repository root:
    python backend/test_task_images.py
Uses a temporary data directory and FastAPI's local TestClient; no network access.
"""
import asyncio, base64, hashlib, json, os, struct, sys, tempfile, unittest, uuid, zlib
from pathlib import Path

tmp=tempfile.TemporaryDirectory()
os.environ["OPENBOT_DATA"]=tmp.name
os.environ["OPENBOT_KEY_ENV"]="TEST_ONLY_UNUSED_KEY"
os.environ["OPENBOT_PORT"]="18573"
os.environ["OPENBOT_BASE_URL"]="http://127.0.0.1:9/v1"
os.environ["OPENBOT_MODEL"]="test-only"
sys.path.insert(0,str(Path(__file__).resolve().parent))
import server
import atexit, contextlib
atexit.register(server.db.close)
from fastapi.testclient import TestClient

url="http://127.0.0.1:18573"
def space_path(sid): return f"/api/v1/workspaces/{sid}"

def png(w,h,rgb=(255,0,0)):
    def chunk(kind,data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
    raw=b"".join(b"\x00"+bytes(rgb)*w for _ in range(h))
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(raw))+chunk(b"IEND",b"")

def jpeg(w,h):
    sof=bytes([0xFF,0xC0])+struct.pack(">HBHHB",17,8,h,w,3)+b"\x01\x11\x00\x02\x11\x01\x03\x11\x01"
    return b"\xff\xd8\xff\xe0"+struct.pack(">H",16)+b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"+b"\xff\xfe\x00\x04ab"+sof+b"\xff\xd9"

def gif(w,h):
    return b"GIF89a"+struct.pack("<HH",w,h)+b"\x80\x00\x00"+b"\x00"*6+b";"

def webp(w,h):
    body=b"VP8X"+struct.pack("<I",10)+bytes([0,0,0,0])+(w-1).to_bytes(3,"little")+(h-1).to_bytes(3,"little")
    return b"RIFF"+struct.pack("<I",len(body)+4)+b"WEBP"+body

def data_url(raw,mime="image/png"):
    return f"data:{mime};base64,"+base64.b64encode(raw).decode()

def send(c,sid,a,key=None):
    return c.post(space_path(sid)+"/commands",json=a,headers={"Idempotency-Key":key or str(uuid.uuid4())})

class Images(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory()
        cls.c=TestClient(server.app,base_url=url)
        cls.c.__enter__()
        sid="pics"
        with server.db:
            server.save(server.blank(dict(id=sid,name="图片联调",description="",demo=False),["proj"]))
        cls.sid=sid

    @classmethod
    def tearDownClass(cls):
        cls.c.__exit__(None,None,None)
        with contextlib.suppress(Exception):
            server.db.close()
        tmp.cleanup()

    def test_01_raw_upload_sniff_dimensions_and_fetch(self):
        c,sid=self.c,self.sid
        cases=[(png(3,2),"image/png","image/png",3,2),(jpeg(7,5),"image/jpeg","image/jpeg",7,5),
               (gif(9,4),"image/gif","image/gif",9,4),(webp(11,6),"image/webp","image/webp",11,6)]
        for i,(raw,ctype,expect,width,height) in enumerate(cases):
            # Declared Content-Type may differ from actual bytes only if not image-like -> reject mismatch.
            r=c.post(space_path(sid)+"/task-images",content=raw,headers={"Content-Type":ctype,"X-File-Name":f"pic-{i}.{expect.split('/')[1]}"})
            self.assertEqual(r.status_code,201,r.text)
            got=r.json()
            self.assertEqual(set(got),{"id","name","type","size","width","height","dataUrl"})
            self.assertEqual((got["type"],got["size"],got["width"],got["height"]),(expect,len(raw),width,height))
            self.assertEqual(got["dataUrl"],f"data:{expect};base64,"+base64.b64encode(raw).decode())
            self.assertEqual(got["name"],f"pic-{i}.{expect.split('/')[1]}")
            fetched=c.get(space_path(sid)+f"/task-images/{got['id']}")
            self.assertEqual(fetched.status_code,200)
            self.assertEqual(fetched.content,raw)
            self.assertEqual(fetched.headers["content-type"],expect)
            self.assertEqual(fetched.headers["x-content-type-options"],"nosniff")

    def test_02_upload_rejections(self):
        c,sid=self.c,self.sid
        # Type comes from bytes, mismatch between declared and actual is refused.
        r=c.post(space_path(sid)+"/task-images",content=png(2,2),headers={"Content-Type":"image/jpeg"})
        self.assertEqual(r.status_code,422,r.text)
        # A PNG renamed to .gif / declared jpeg is not trusted.
        self.assertEqual(c.post(space_path(sid)+"/task-images",content=b"not an image",headers={"Content-Type":"image/png"}).status_code,422)
        svg=b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
        self.assertEqual(c.post(space_path(sid)+"/task-images",content=svg,headers={"Content-Type":"image/svg+xml"}).status_code,422)
        self.assertEqual(c.post(space_path(sid)+"/task-images",content=png(1,1)+b"\x00"*(5*1024*1024),headers={"Content-Type":"image/png"}).status_code,413)
        # Unknown content-type for an empty body is a 422; empty declared image gets its own message.
        self.assertIn(c.post(space_path(sid)+"/task-images",content=b"").status_code,(413,422))
        self.assertEqual(c.post(space_path(sid)+"/task-images",content=b"",headers={"Content-Type":"image/png"}).status_code,413)
        # JSON declarations (type/size/width/height) on the command are ignored in favour of server facts.
        r=send(c,sid,{"type":"create","title":"伪造元数据","category":"Feature","source":"proj","priority":"normal",
            "attachments":[{"id":"client-chosen-id","name":"x.png","type":"image/jpeg","size":1,"width":9999,"height":9999,"dataUrl":data_url(png(3,2))}]})
        self.assertEqual(r.status_code,200,r.text)
        t=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==r.json()["id"])
        a=t["attachments"][0]
        self.assertNotEqual(a["id"],"client-chosen-id")
        self.assertEqual((a["type"],a["size"],a["width"],a["height"]),("image/png",len(png(3,2)),3,2))
        # Fake base64 / non-image payloads / foreign ids are rejected and leave no task behind.
        before=len(c.get(space_path(sid)+"/factory").json()["tasks"])
        for bad in ("data:image/png;base64,@@@","data:text/plain;base64,aGVsbG8=","data:image/png;base64,"+base64.b64encode(b"plain text").decode()):
            r=send(c,sid,{"type":"create","title":"坏图","category":"Feature","source":"proj","attachments":[{"dataUrl":bad}]})
            self.assertEqual(r.status_code,422,r.text)
        self.assertEqual(send(c,sid,{"type":"create","title":"不存在","category":"Feature","source":"proj","attachments":[{"id":"deadbeefdeadbeef"}]}).status_code,422)
        self.assertEqual(len(c.get(space_path(sid)+"/factory").json()["tasks"]),before)
        self.assertEqual(c.get(space_path(sid)+"/task-images/not-a-real-id").status_code,404)
        self.assertEqual(c.get(space_path(sid)+"/task-images/..%2F..%2Fspaces").status_code,404)

    def test_03_create_edit_add_remove_keep(self):
        c,sid=self.c,self.sid
        with server.db:
            s=server.load(sid); s["paused"]=True; server.save(s)
        a1=png(4,4,(255,0,0)); a2=jpeg(5,3); a3=gif(2,6)
        r=send(c,sid,{"type":"create","title":"带图任务","category":"Feature","source":"proj","priority":"high",
            "description":"三张图","acceptance":"按图实现","attachments":[{"dataUrl":data_url(a1)},{"dataUrl":data_url(a2,"image/jpeg")}]})
        self.assertEqual(r.status_code,200,r.text)
        tid=r.json()["id"]
        def task():
            return next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid)
        t=task()
        self.assertEqual([a["type"] for a in t["attachments"]],["image/png","image/jpeg"])
        first=t["attachments"][0]["id"]; second=t["attachments"][1]["id"]
        # Static upload endpoint returns public metadata; staged bytes are persisted by the command.
        stage=c.post(space_path(sid)+"/task-images",content=a3,headers={"Content-Type":"image/gif","X-File-Name":"stage.gif"}).json()
        r=send(c,sid,{"type":"edit","id":tid,"version":t["version"],"title":"带图任务","category":"Feature","source":"proj","priority":"high",
            "description":"改描述","acceptance":"按图实现","modelId":"configured",
            "attachments":[{"id":first},{"id":stage["id"]},{"dataUrl":data_url(a3,"image/gif")}],
            "detail":{"description":"改描述","acceptance":"按图实现","images":[{"id":first}]}})
        self.assertEqual(r.status_code,200,r.text)
        t=task()
        self.assertEqual(t["description"],"改描述")
        self.assertEqual([a["id"] for a in t["attachments"]],[first,stage["id"],t["attachments"][2]["id"]])
        self.assertEqual([a["type"] for a in t["attachments"]],["image/png","image/gif","image/gif"])
        # Unremoved original keeps identical bytes; removed one is revoked.
        self.assertEqual(c.get(space_path(sid)+f"/task-images/{first}").content,a1)
        self.assertEqual(c.get(space_path(sid)+f"/task-images/{second}").status_code,404)
        kept=t["attachments"]
        # Editing without attachments field keeps existing ones (older clients).
        r=send(c,sid,{"type":"edit","id":tid,"version":t["version"],"title":"仅改文字","category":"Feature","source":"proj","priority":"high",
            "description":"改描述","acceptance":"按图实现","modelId":"configured"})
        self.assertEqual(r.status_code,200,r.text)
        t=task()
        self.assertEqual([a["id"] for a in t["attachments"]],[a["id"] for a in kept])
        # Explicit empty list removes all and revokes files.
        r=send(c,sid,{"type":"edit","id":tid,"version":t["version"],"title":"移除图片","category":"Feature","source":"proj","priority":"high",
            "description":"无图","acceptance":"按图实现","modelId":"configured","attachments":[]})
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(task()["attachments"],[])
        self.assertEqual(c.get(space_path(sid)+f"/task-images/{first}").status_code,404)
        # Preserve all images beyond the old six-image limit.
        seven=[{"dataUrl":data_url(png(1,1))} for _ in range(7)]
        r=send(c,sid,{"type":"create","title":"超限","category":"Feature","source":"proj","attachments":seven})
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(len(server.find(server.load(sid),r.json()["id"])["attachments"]),7)

    def test_04_isolation_and_history_and_delete(self):
        c,sid=self.c,self.sid
        other="other-space"
        with server.db:
            server.save(server.blank(dict(id=other,name="另一个",description="",demo=False),["proj"]))
            s=server.load(sid); s["paused"]=True; server.save(s)
        raw=png(6,6,(0,255,0))
        a=c.post(space_path(sid)+"/task-images",content=raw,headers={"Content-Type":"image/png"}).json()
        # Staged uploads are workspace-scoped.
        self.assertEqual(c.get(space_path(other)+f"/task-images/{a['id']}").status_code,404)
        r=send(c,sid,{"type":"create","title":"流转","category":"Feature","source":"proj","attachments":[{"id":a["id"]}],"description":"详情"})
        self.assertEqual(r.status_code,200,r.text)
        tid=r.json()["id"]
        t=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid)
        self.assertEqual(t["phase"],"queue")
        page=c.get(space_path(sid)+"/factory").json()
        self.assertNotIn("uploads",page)
        self.assertEqual(page["tasks"][0]["attachments"][0]["id"],a["id"])
        # Idempotency: repeating the same key with the same image set returns the cached answer
        # without creating a second task; the stored signature holds no raw base64.
        body={"type":"create","title":"幂等带图","category":"Feature","source":"proj","attachments":[{"dataUrl":data_url(raw)}]}
        key="idem-"+uuid.uuid4().hex
        r1=send(c,sid,body,key=key); self.assertEqual(r1.status_code,200,r1.text)
        n=len(c.get(space_path(sid)+"/factory").json()["tasks"])
        r2=send(c,sid,body,key=key); self.assertEqual(r2.status_code,200,r2.text)
        self.assertEqual(r2.json()["id"],r1.json()["id"])
        self.assertEqual(len(c.get(space_path(sid)+"/factory").json()["tasks"]),n)
        # The stored signature keeps only a hash -> no raw base64 bytes in the commands table.
        stored=server.db.execute("SELECT body FROM commands WHERE key=?",(key,)).fetchone()[0]
        self.assertNotIn(base64.b64encode(raw).decode()[:64],stored)
        self.assertEqual(json.loads(stored)[1]["attachments"][0],{"dataUrl":hashlib.sha256(data_url(raw).encode()).hexdigest(),"name":None})
        other={"type":"create","title":"幂等带图","category":"Feature","source":"proj","attachments":[{"dataUrl":data_url(png(2,3))}]}
        self.assertEqual(send(c,sid,other,key=key).status_code,409)
        # Another task cannot steal the referenced image.
        self.assertEqual(send(c,sid,{"type":"create","title":"偷图","category":"Feature","source":"proj","attachments":[{"id":a["id"]}]}).status_code,409)
        # Wrong version -> 409, image intact; right version deletes task and revokes its file.
        self.assertEqual(send(c,sid,{"type":"removeTask","id":tid,"version":t["version"]+1}).status_code,409)
        self.assertEqual(send(c,sid,{"type":"removeTask","id":tid,"version":t["version"]}).status_code,200)
        self.assertEqual(c.get(space_path(sid)+f"/task-images/{a['id']}").status_code,404)
        detail=c.get(space_path(sid)+f"/tasks/{tid}")
        self.assertEqual(detail.status_code,200,detail.text)
        hist=detail.json()["history"]
        self.assertTrue(hist)
        self.assertEqual(hist[0]["attachments"][0]["id"],a["id"])
        self.assertEqual(hist[0]["attachments"][0]["dataUrl"],data_url(raw))
        self.assertEqual(hist[0]["attachments"][0]["type"],"image/png")
        self.assertEqual((hist[0]["attachments"][0]["width"],hist[0]["attachments"][0]["height"]),(6,6))
        # Deleted id cannot be referenced again.
        self.assertEqual(send(c,sid,{"type":"create","title":"复活","category":"Feature","source":"proj","attachments":[{"id":a["id"]}]}).status_code,422)
        # A task in progress/review cannot be deleted.
        r=send(c,sid,{"type":"create","title":"执行中不可删","category":"Feature","source":"proj","attachments":[{"dataUrl":data_url(raw)}]})
        tid3=r.json()["id"]
        t3=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid3)
        server.update(sid,tid3,t3["version"],phase="code")
        self.assertEqual(send(c,sid,{"type":"removeTask","id":tid3,"version":t3["version"]+1}).status_code,409)
        self.assertIn(tid3,[x["id"] for x in c.get(space_path(sid)+"/factory").json()["tasks"]])
        with server.db:
            s=server.load(sid); s["paused"]=False; server.save(s)

    def test_05_flow_keeps_attachments_and_runner_receives_paths(self):
        c,sid=self.c,self.sid
        with server.db:
            s=server.load(sid)
            # Drive the phases by hand below; keep the scheduler paused so the worker
            # cannot claim the task between two manual transitions.
            s["paused"]=True
            for t in s["tasks"]:
                if t["phase"] not in ("queue","done"):
                    t["phase"]="done"
            server.save(s)
        raw=png(8,4,(0,0,255))
        r=send(c,sid,{"type":"create","title":"流转保留","category":"Feature","source":"proj","attachments":[{"dataUrl":data_url(raw)}],"description":"原始需求"})
        tid=r.json()["id"]
        def detail(): return c.get(space_path(sid)+f"/tasks/{tid}").json()
        t=detail()["task"]; aid=t["attachments"][0]["id"]
        # Fake the CrewAI report side: drive server.update the same way run() does at each phase.
        def transition(**fields):
            nonlocal t
            v=server.update(sid,tid,t["version"],**fields)
            self.assertIsNotNone(v)
            t=detail()["task"]
        transition(phase="claim",agent=0,attempt=1)
        transition(phase="code")
        transition(phase="test",files=[{"path":"a.txt","content":"x"}],checks="ok")
        transition(phase="review",audit="pass",summary="done")
        self.assertEqual([a["id"] for a in t["attachments"]],[aid])
        self.assertEqual(t["attachments"][0]["dataUrl"],data_url(raw))
        # approve -> done, delivery keeps reference and image is still fetchable.
        self.assertEqual(send(c,sid,{"type":"approve","id":tid,"version":t["version"]}).status_code,200)
        self.assertEqual(detail()["task"]["phase"],"done")
        self.assertEqual([a["id"] for a in detail()["task"]["attachments"]],[aid])
        repo=c.get(space_path(sid)+"/factory").json()["repos"]["proj"]
        self.assertEqual(repo["pending"][0]["images"][0]["id"],aid)
        self.assertEqual(c.get(space_path(sid)+f"/task-images/{aid}").content,raw)
        self.assertEqual(detail()["history"][0]["attachments"][0]["id"],aid)
        # rework/retry keep attachments and history snapshots keep them too.
        r=send(c,sid,{"type":"create","title":"退回保留","category":"Feature","source":"proj","attachments":[{"dataUrl":data_url(raw)}]})
        tid2=r.json()["id"]; t2=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid2)
        v=server.update(sid,tid2,t2["version"],phase="review",audit="bad",summary="s",files=[{"path":"a.txt","content":"x"}],checks="ok")
        self.assertIsNotNone(v)
        t2=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid2)
        self.assertEqual(send(c,sid,{"type":"rework","id":tid2,"version":t2["version"],"reason":"重做"}).status_code,200)
        t2=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid2)
        self.assertEqual(t2["phase"],"queue"); self.assertEqual(t2["attachments"][0]["dataUrl"],data_url(raw))
        v=server.update(sid,tid2,t2["version"],phase="fix",error="boom")
        t2=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid2)
        self.assertEqual(send(c,sid,{"type":"retry","id":tid2,"version":t2["version"]}).status_code,200)
        t2=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid2)
        self.assertEqual(t2["phase"],"queue"); self.assertEqual(t2["attachments"][0]["dataUrl"],data_url(raw))
        # approveAll keeps images on every captured task.
        s=server.load(sid); before={x["id"]:x["attachments"] for x in s["tasks"]}
        # Put the second task directly in review then approve it in bulk.
        # The second task was never claimed by an employee (we only faked the phase);
        # approveAll would refuse to deliver a task without a claimant (409). Give it
        # a claimant first, as a real run() would at claim time.
        v=server.update(sid,tid2,t2["version"],phase="review",agent=0,attempt=1,audit="ok",summary="s",files=[{"path":"a.txt","content":"x"}],checks="ok")
        self.assertIsNotNone(v)
        s=server.load(sid)
        snap=next(x for x in s["tasks"] if x["id"]==tid2)
        r=send(c,sid,{"type":"approveAll","items":[{"id":tid2,"version":snap["version"]}]})
        self.assertEqual(r.status_code,200,r.text)
        t2=next(x for x in c.get(space_path(sid)+"/factory").json()["tasks"] if x["id"]==tid2)
        self.assertEqual(t2["phase"],"done"); self.assertEqual(t2["attachments"][0]["id"],before[tid2][0]["id"])
        # The job sent to team.py: absolute server path plus a copy inside the workspace.
        s=server.load(sid)
        snap=next(x for x in s["tasks"] if x["id"]==tid)
        captured={}
        class FakeStdin:
            def write(self,data): captured["job"]=json.loads(data)
            async def drain(self): pass
            def close(self): pass
        class FakeStdout:
            async def readline(self): return b""
        class FakeProc:
            stdin=FakeStdin(); stdout=FakeStdout(); returncode=None
            def kill(self): self.returncode=0
            async def wait(self): return 0
        async def fake_exec(*args,**kw): return FakeProc()
        orig=asyncio.create_subprocess_exec
        server.asyncio.create_subprocess_exec=fake_exec
        try:
            # run() runs one relay station; the claim version is handed in by the scheduler.
            asyncio.run(server.run(sid,snap["id"],snap["version"],s["crew"][0],s["models"][0]))
        finally:
            server.asyncio.create_subprocess_exec=orig
        # reset the claimed task to a clean done state for any later steps
        with server.db:
            st=server.load(sid)
            jt=next(x for x in st["tasks"] if x["id"]==tid); jt["phase"]="done"; jt.pop("error",None)
            server.save(st)
        job=captured["job"]
        self.assertEqual(job["description"],"原始需求")
        self.assertEqual(job["attachments"][0]["id"],aid)
        self.assertEqual(job["attachments"][0]["type"],"image/png")
        self.assertEqual((job["attachments"][0]["width"],job["attachments"][0]["height"]),(8,4))
        path=job["attachments"][0]["path"]
        self.assertTrue(os.path.isabs(path)); self.assertEqual(Path(path).read_bytes(),raw)
        self.assertNotIn("dataUrl",job["attachments"][0])
        # The image is copied into the workspace assets/ dir and job carries that path too.
        wpath=job["attachments"][0]["workspacePath"]
        self.assertTrue(os.path.isabs(wpath))
        base=Path(server.workspace_dir(server.load(sid)))
        self.assertEqual(Path(wpath).resolve(),(base/"assets").resolve()/job["attachments"][0]["name"])
        self.assertEqual(Path(wpath).read_bytes(),raw)

    def test_06_checkpoint_rework_and_clear(self):
        sid="resume"
        s=server.blank(dict(id=sid,name=sid,description="",demo=False),["proj"])
        s["paused"]=True
        with server.db:
            server.save(s)
        create=dict(type="create",title="Fix layout",source="proj",category="Bug")
        tid=send(self.c,sid,create).json()["id"]
        def task():
            return server.find(server.load(sid),tid)
        plan=dict(developer="fix",reviewer="check")
        files=[dict(path="index.html",content="<main>ok</main>")]
        server.update(sid,tid,task()["version"],phase="test",plan=plan,files=files,checks="ok")
        server.recover_interrupted(sid)
        self.assertEqual((task()["phase"],server.stage_of(task()),task()["fraction"]),("queue","qa",.5))
        server.advance(sid,tid,task()["version"],dict(stage="qa",qaPassed=False,audit="change layout"))
        server.advance(sid,tid,task()["version"],dict(stage="lead",final=True,passed=False,summary="changes"))
        self.assertEqual(task()["phase"],"review")
        self.assertEqual(send(self.c,sid,dict(type="rework",id=tid,version=task()["version"])).status_code,200)
        self.assertEqual((task()["plan"],server.stage_of(task()),task()["feedback"]),(plan,"code","change layout"))
        server.update(sid,tid,task()["version"],phase="code")
        other=send(self.c,sid,create).json()["id"]
        self.assertEqual(send(self.c,sid,dict(type="clearTasks")).json()["removed"],[other])
        self.assertEqual(task()["phase"],"code")

    def test_07_usage_and_scheduling(self):
        sid="usage"
        s=server.blank(dict(id=sid,name=sid,description="",demo=False),["proj"])
        with server.db:
            server.save(s)
        server.record_usage(sid,1,"code","Dev","local",dict(prompt_tokens=100,completion_tokens=50,
            prompt_tokens_details=dict(cached_tokens=40),cost_usd=.01))
        server.record_usage(sid,1,"code","Dev","local",None)
        row=self.c.get(space_path(sid)+"/usage?days=7").json()[0]
        self.assertEqual((row["calls"],row["total"],row["cached"],row["cost"],row["measured"]),(2,150,40,.01,1))
        self.assertEqual(self.c.get(space_path(self.sid)+"/usage").json(),[])
        s["tasks"]=[dict(id=1,phase="code",agent=0),dict(id=2,phase="queue",priority="high",plan={}),
                    dict(id=3,phase="queue",priority="low")]
        self.assertEqual(server.next_assignment(s)[0]["id"],3)
        s["tasks"][0]["phase"]="review"
        self.assertEqual(server.next_assignment(s)[0]["id"],2)

if __name__=="__main__":
    unittest.main(verbosity=2)
