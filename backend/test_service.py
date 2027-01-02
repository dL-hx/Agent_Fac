
"""Integration test. Runs the real CrewAI runtime against loopback fixtures, no paid requests."""
import json, os, shutil, tempfile, threading, time, unittest, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

tmp=tempfile.TemporaryDirectory()
os.environ["OPENBOT_DATA"]=tmp.name
os.environ["OPENBOT_KEY_ENV"]="TEST_ONLY_UNUSED_KEY"
os.environ["OPENBOT_PORT"]="18572"
os.environ["GITHUB_TOKEN"]="test-token"
calls=[]
model_calls=[]
dev_runs=[0]
answers=[
    '{"developer":"DEV_ASSIGN: 实现加法","reviewer":"QA_ASSIGN: 检查加法"}',
    json.dumps({"files":[
        {"path":"src/add.js","content":"export function add(a,b){return a+b}\n"},
        {"path":"src/add.py","content":"def add(a, b):\n    return a + b\n"},
        {"path":"README.md","content":"# 加法项目\n\n运行：node src/add.js\n"}],
        "summary":"实现加法模块，附运行说明"},ensure_ascii=False),
    '{"passed":true,"report":"QA_REPORT: 加法符合要求"}',
    '{"approved":true,"summary":"主控已复核"}'
]

class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path=="/v1/models":
            body=json.dumps({"object":"list","data":[{"id":"fixture-chat"},{"id":"fixture-alt"}]}).encode()
            self.send_response(200)
        else:
            body=b'{"error":"not found"}'
            self.send_response(404)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        req=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        calls.append(json.dumps(req["messages"],ensure_ascii=False))
        model_calls.append(req.get("model"))
        idx=(len(calls)-1)%4
        answer=answers[idx]
        if idx==1:
            # Each run also delivers a unique file so pending deliveries stay distinguishable.
            dev_runs[0]+=1
            project=json.loads(answer)
            project["files"].append({"path":f"docs/run-{dev_runs[0]}.md","content":f"# 第 {dev_runs[0]} 次运行\n"})
            answer=json.dumps(project,ensure_ascii=False)
        body=json.dumps({"choices":[{"message":{"role":"assistant","content":"Final Answer: "+answer}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self,*args): pass

gh_calls=[]
gh_state={"fail_push":False,"commit":""}

class GitHubFixture(BaseHTTPRequestHandler):
    def reply(self,code,payload):
        body=json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def read_json(self):
        length=int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(length)) if length else None
    def authorized(self):
        if self.headers.get("Authorization")=="Bearer test-token":
            return True
        self.reply(401,{"message":"Bad credentials"})
        return False
    def do_GET(self):
        data=self.read_json()
        gh_calls.append(["GET",self.path,data])
        if not self.authorized(): return
        if self.path=="/repos/acme/demo":
            return self.reply(200,{"full_name":"acme/demo"})
        if self.path.startswith("/repos/acme/demo/git/ref/heads/"):
            return self.reply(200,{"ref":"refs/"+self.path.split("/git/ref/")[1],"object":{"sha":"a"*40}})
        if self.path=="/repos/acme/demo/git/commits/"+"a"*40:
            return self.reply(200,{"sha":"a"*40,"tree":{"sha":"b"*40}})
        return self.reply(404,{"message":"Not Found"})
    def do_POST(self):
        data=self.read_json()
        gh_calls.append(["POST",self.path,data])
        if not self.authorized(): return
        if gh_state["fail_push"]:
            return self.reply(500,{"message":"fixture push failure"})
        if self.path=="/repos/acme/demo/git/blobs":
            return self.reply(201,{"sha":uuid.uuid4().hex.ljust(40,"0")[:40]})
        if self.path=="/repos/acme/demo/git/trees":
            return self.reply(201,{"sha":uuid.uuid4().hex.ljust(40,"0")[:40]})
        if self.path=="/repos/acme/demo/git/commits":
            gh_state["commit"]=uuid.uuid4().hex.ljust(40,"0")[:40]
            return self.reply(201,{"sha":gh_state["commit"]})
        return self.reply(404,{"message":"Not Found"})
    def do_PATCH(self):
        data=self.read_json()
        gh_calls.append(["PATCH",self.path,data])
        if not self.authorized(): return
        if gh_state["fail_push"]:
            return self.reply(500,{"message":"fixture push failure"})
        if self.path=="/repos/acme/demo/git/refs/heads/main":
            return self.reply(200,{"object":{"sha":data["sha"]}})
        return self.reply(404,{"message":"Not Found"})
    def log_message(self,*args): pass

fixture=ThreadingHTTPServer(("127.0.0.1",0),Fixture)
gh_fixture=ThreadingHTTPServer(("127.0.0.1",0),GitHubFixture)
os.environ["OPENBOT_BASE_URL"]=f"http://127.0.0.1:{fixture.server_port}/v1"
os.environ["OPENBOT_GITHUB_API"]=f"http://127.0.0.1:{gh_fixture.server_port}"
os.environ["OPENBOT_MODEL"]="test-only"
import server
import atexit
atexit.register(server.db.close)
from fastapi.testclient import TestClient

path="/api/v1/workspaces/main"
url="http://127.0.0.1:18572"
DEFAULT_NAMES=["Atlas","Kasia","Forge","Bartek","Ola","Scout","Tomek","Zosia","Pulse","Kuba","Maja","Echo","Hania","Nova","Igor","Lena"]
def space_path(sid):
    return f"/api/v1/workspaces/{sid}"
def send_to(client,sid,a,key=None):
    return client.post(space_path(sid)+"/commands",json=a,headers={"Idempotency-Key":key or str(uuid.uuid4())})
def send(client,a,key=None):
    return send_to(client,"main",a,key)
def get_space(c,sid):
    return c.get(space_path(sid)+"/factory").json()
def snapshot(c):
    return get_space(c,"main")
def task_of(c,tid):
    return next(t for t in snapshot(c)["tasks"] if t["id"]==tid)
def task_in(c,sid,tid):
    return next(t for t in get_space(c,sid)["tasks"] if t["id"]==tid)
def totals(*counts):
    return list(counts)+[0]*(16-len(counts))

def ready(c):
    for _ in range(240):
        t=snapshot(c)["tasks"][0]
        if t.get("error") or t["phase"]=="review":
            return t
        time.sleep(.5)
    raise AssertionError("Crew timeout")

def wait_phase(c,tid,phase,timeout=120,sid="main"):
    for _ in range(timeout*2):
        t=task_in(c,sid,tid)
        if t["phase"]==phase:
            return t
        if phase=="review" and t.get("error"):
            return t
        time.sleep(.5)
    raise AssertionError(f"Task {tid} did not reach {phase}: {task_in(c,sid,tid)}")

def save_agent(c,sid,agent):
    body={"type":"saveAgent","agent":agent}
    if "id" in agent:
        body["id"]=agent["id"]
    return send_to(c,sid,body)

class Service(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        for httpd in (fixture,gh_fixture):
            threading.Thread(target=httpd.serve_forever,daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        for httpd in (fixture,gh_fixture):
            httpd.shutdown()

    def test_auto_approval(self):
        sid="auto"
        create=dict(type="create",title="自动审核任务",category="Feature",source="proj")
        with TestClient(server.app,base_url=url) as c:
            added=send(c,{"type":"addWorkspace","workspace":{"id":sid,"name":"自动审核"},"sources":["proj"]})
            self.assertEqual(added.status_code,200,added.text)
            # Off by default: a finished task waits in review and is never forced through.
            self.assertFalse(get_space(c,sid)["auto"])
            self.assertEqual(send_to(c,sid,create).status_code,200)
            self.assertEqual(wait_phase(c,1,"review",sid=sid)["phase"],"review")
            time.sleep(1.0)
            self.assertEqual(task_in(c,sid,1)["phase"],"review")
            # The switch toggles, and a stale view of it is rejected.
            self.assertEqual(send_to(c,sid,{"type":"auto","auto":False}).status_code,200)
            self.assertTrue(get_space(c,sid)["auto"])
            self.assertEqual(send_to(c,sid,{"type":"auto","auto":False}).status_code,409)
            # Auto-approval on: the waiting task is delivered without a human decision.
            self.assertEqual(wait_phase(c,1,"done",sid=sid)["phase"],"done")
            self.assertEqual(sum(get_space(c,sid)["totals"]),1)
            # A new task runs the whole relay and ships on its own.
            self.assertEqual(send_to(c,sid,create).status_code,200)
            self.assertEqual(wait_phase(c,2,"done",sid=sid)["phase"],"done")
            self.assertEqual(sum(get_space(c,sid)["totals"]),2)
            # Turning it off again leaves the next task for a human.
            self.assertEqual(send_to(c,sid,{"type":"auto","auto":True}).status_code,200)
            self.assertFalse(get_space(c,sid)["auto"])
            self.assertEqual(send_to(c,sid,create).status_code,200)
            self.assertEqual(wait_phase(c,3,"review",sid=sid)["phase"],"review")
            time.sleep(1.0)
            self.assertEqual(task_in(c,sid,3)["phase"],"review")

    def test_default_prompts_and_legacy_backfill(self):
        # Sixteen distinct job descriptions: every preset has its own role and prompt.
        self.assertEqual(len(server.DEFAULT_CREW),16)
        self.assertTrue(all(a["role"] and a["prompt"] for a in server.DEFAULT_CREW))
        self.assertEqual(len({a["prompt"] for a in server.DEFAULT_CREW}),16)
        self.assertEqual(len({a["role"] for a in server.DEFAULT_CREW}),16)
        # A workspace saved before prompts existed had no role/prompt on its crew.
        legacy=[dict(id=i,name=a["name"],color=a["color"],shape=a["shape"],enabled=True,role="",prompt="",modelId="",archived=False)
                for i,a in enumerate(server.DEFAULT_CREW)]
        legacy[0].update(role="总架构师",prompt="用户自定义提示词")
        legacy[1]["name"]="改过名的员工"
        body=dict(workspace=dict(id="legacy",name="旧工作区",description="",demo=False),sources=["proj"],
                  models=[],defaultModelId="",crew=legacy,tasks=[],events=[],totals=[0]*16,
                  paused=True,auto=False,speed=1,nextTaskId=1,cursor=0,api=True)
        with server.db:
            server.db.execute("INSERT OR REPLACE INTO spaces VALUES (?,?)",("legacy",json.dumps(body,ensure_ascii=False)))
        try:
            loaded=server.load("legacy")
            crew=loaded["crew"]
            # Untouched preset employees receive their default job description and prompt...
            self.assertEqual(crew[2]["role"],next(a["role"] for a in server.DEFAULT_CREW if a["id"]==2))
            self.assertEqual(crew[15]["prompt"],server.DEFAULT_CREW[15]["prompt"])
            self.assertTrue(all(a["role"] and a["prompt"] for a in crew[2:]))
            # ...while anything the user already customised or renamed is left alone.
            self.assertEqual((crew[0]["role"],crew[0]["prompt"]),("总架构师","用户自定义提示词"))
            self.assertEqual((crew[1]["name"],crew[1]["role"],crew[1]["prompt"]),("改过名的员工","",""))
        finally:
            with server.db:
                server.db.execute("DELETE FROM spaces WHERE id=?",("legacy",))

    def test_local_model_endpoint_credentials(self):
        # A local OpenAI-compatible gateway added from the model centre needs no key.
        local=dict(baseUrl="http://127.0.0.1:8787/v1",keyEnv="")
        self.assertEqual(server.credential(local),"")
        self.assertEqual(server.credential(dict(baseUrl="http://localhost:1234/v1",keyEnv="")),"")
        # Loopback with an explicit key variable reads that variable, and fails clearly when it is missing.
        os.environ["LOOPBACK_TEST_KEY"]="loop-key"
        try:
            self.assertEqual(server.credential(dict(baseUrl="http://127.0.0.1:8787/v1",keyEnv="LOOPBACK_TEST_KEY")),"loop-key")
            with self.assertRaises(ValueError):
                server.credential(dict(baseUrl="http://127.0.0.1:8787/v1",keyEnv="LOOPBACK_MISSING_KEY"))
        finally:
            os.environ.pop("LOOPBACK_TEST_KEY",None)
        # Remote endpoints still require the server-level OPENBOT_BASE_URL, never arbitrary URLs.
        with self.assertRaises(ValueError):
            server.credential(dict(baseUrl="https://untrusted.example/v1",keyEnv=""))
        # The server-configured endpoint keeps working (loopback fixture in tests).
        self.assertEqual(server.credential(dict(baseUrl=os.environ["OPENBOT_BASE_URL"],keyEnv="")),"")

    def test_model_discovery_and_local_model_without_key(self):
        local=dict(id="local-gateway",name="本机 API",provider="Local API",model="fixture-chat",
            baseUrl="http://127.0.0.1:8787/v1",keyEnv="",temperature=0.3,maxTokens=4096)
        with TestClient(server.app,base_url=url) as c:
            try:
                res=send(c,{"type":"saveModel","model":local,"makeDefault":False})
                self.assertEqual(res.status_code,200,res.text)
                saved=next(m for m in snapshot(c)["models"] if m["id"]=="local-gateway")
                self.assertEqual((saved["baseUrl"],saved["keyEnv"]),("http://127.0.0.1:8787/v1",""))
                self.assertEqual(server.credential(saved),"")

                # The configured OpenAI-compatible fixture lists its models through the proxy route.
                got=c.get("/api/v1/models/discover",params={"baseUrl":os.environ["OPENBOT_BASE_URL"]})
                self.assertEqual(got.status_code,200,got.text)
                self.assertEqual(got.json(),{"models":["fixture-chat","fixture-alt"]})

                # A loopback gateway needs no key, but an explicit missing key variable is reported.
                no_key=c.get("/api/v1/models/discover",params={"baseUrl":os.environ["OPENBOT_BASE_URL"]})
                self.assertEqual(no_key.status_code,200,no_key.text)
                missing=c.get("/api/v1/models/discover",params={"baseUrl":os.environ["OPENBOT_BASE_URL"],"keyEnv":"MODEL_TEST_MISSING_KEY"})
                self.assertEqual(missing.status_code,422)
                self.assertIn("MODEL_TEST_MISSING_KEY",missing.json()["detail"])

                # Bad URLs and arbitrary remote hosts never reach the network.
                for params in (
                    {"baseUrl":"http://127.0.0.1:8787/v1?target=other"},
                    {"baseUrl":"file:///c:/windows/win.ini"},
                    {"baseUrl":"https://untrusted.example/v1"},
                    {"baseUrl":"http://127.0.0.1:8787/v1","keyEnv":"sk-not-a-variable"},
                ):
                    self.assertEqual(c.get("/api/v1/models/discover",params=params).status_code,422,params)
                # Upstream failures are surfaced without crashing the settings page.
                failed=c.get("/api/v1/models/discover",params={"baseUrl":os.environ["OPENBOT_BASE_URL"]+"/missing"})
                self.assertEqual(failed.status_code,502,failed.text)
                self.assertIn("404",failed.json()["detail"])
                bad=dict(local,id="bad-url",baseUrl="http://127.0.0.1:8787/v1?x=1")
                self.assertEqual(send(c,{"type":"saveModel","model":bad,"makeDefault":False}).status_code,422)
            finally:
                send(c,{"type":"removeModel","id":"local-gateway"})

    def test_agent_management(self):
        sid="agents"
        base=len(calls)
        answers[2]='{"passed":true,"report":"QA_REPORT: 加法符合要求"}'
        with TestClient(server.app,base_url=url) as c:
            added=send(c,{"type":"addWorkspace","workspace":{"id":sid,"name":"员工测试"},"sources":["proj"]})
            self.assertEqual(added.status_code,200,added.text)
            self.assertEqual(send_to(c,sid,{"type":"pause","paused":False}).status_code,200)
            s=get_space(c,sid)
            self.assertEqual([a["name"] for a in s["crew"]],DEFAULT_NAMES)
            self.assertEqual([a["id"] for a in s["crew"]],list(range(16)))
            self.assertTrue(all(a["enabled"] and not a["archived"] and a["prompt"] and a["role"] and a["modelId"]=="" for a in s["crew"]))
            self.assertEqual(len({a["role"] for a in s["crew"]}),16)
            self.assertEqual(s["totals"],[0]*16)

            valid=dict(name="  Ada  ",role=" 数据工程师 ",prompt=" 总是写测试 ",color="#ABCDEF",shape="bunny",enabled=True,modelId="nope")
            def bad(**changes):
                return save_agent(c,sid,dict(valid,**changes))
            self.assertEqual(bad(name="   ").status_code,422)
            self.assertEqual(bad(name="x"*25).status_code,422)
            self.assertEqual(bad(role="x"*41).status_code,422)
            self.assertEqual(bad(prompt="x"*4001).status_code,422)
            self.assertEqual(bad(color="red").status_code,422)
            self.assertEqual(bad(shape="star").status_code,422)
            self.assertEqual(bad(enabled="yes").status_code,422)
            self.assertEqual(bad(name="atlas").status_code,409)
            created=save_agent(c,sid,valid)
            self.assertEqual(created.status_code,200,created.text)
            ada=created.json()["agent"]
            self.assertEqual(ada["id"],16)
            self.assertEqual(ada["name"],"Ada")
            self.assertEqual(ada["role"],"数据工程师")
            self.assertEqual(ada["prompt"],"总是写测试")
            self.assertEqual(ada["color"],"#abcdef")
            self.assertEqual(ada["shape"],"bunny")
            self.assertEqual(ada["modelId"],"")
            self.assertFalse(ada["archived"])
            self.assertEqual(get_space(c,sid)["totals"],[0]*17)
            self.assertEqual(bad(name="ADA").status_code,409)

            updated=save_agent(c,sid,dict(ada,name="Ada Lovelace",role="测试架构师",prompt="使用 Python",modelId="local-qwen",enabled=False))
            self.assertEqual(updated.status_code,200,updated.text)
            self.assertEqual(updated.json()["agent"]["id"],16)
            self.assertEqual(get_space(c,sid)["crew"][16]["name"],"Ada Lovelace")
            self.assertEqual(get_space(c,sid)["crew"][16]["modelId"],"local-qwen")
            self.assertEqual(save_agent(c,sid,dict(ada,name="Atlas",enabled=True)).status_code,409)
            self.assertEqual(save_agent(c,sid,dict(ada,id=999,name="Ghost")).status_code,404)
            self.assertEqual(send_to(c,sid,{"type":"removeAgent","id":999}).status_code,404)

            self.assertEqual(save_agent(c,sid,dict(s["crew"][0],name="atlas",role="总架构师",prompt="全链路把关")).status_code,200)
            self.assertEqual(get_space(c,sid)["crew"][0]["role"],"总架构师")
            self.assertEqual(get_space(c,sid)["crew"][0]["prompt"],"全链路把关")
            removed=send_to(c,sid,{"type":"removeAgent","id":16})
            self.assertEqual(removed.status_code,200,removed.text)
            archived=get_space(c,sid)["crew"][16]
            self.assertTrue(archived["archived"])
            self.assertFalse(archived["enabled"])
            self.assertEqual(archived["name"],"Ada Lovelace")
            self.assertEqual(archived["color"],"#abcdef")
            self.assertEqual(archived["role"],"测试架构师")
            self.assertEqual(archived["prompt"],"")
            self.assertEqual(archived["modelId"],"")
            self.assertEqual(len(get_space(c,sid)["crew"]),17)
            self.assertEqual(save_agent(c,sid,dict(archived,id=16)).status_code,404)
            self.assertEqual(send_to(c,sid,{"type":"removeAgent","id":16}).status_code,404)

            # A second, working model lets the test tell the employee's preferred model from the workspace default.
            alt="fixture-alt-model"
            model=dict(id="fixture-alt",name="Fixture Alt",provider="OpenAI-compatible",model=alt,
                baseUrl=os.environ["OPENBOT_BASE_URL"],keyEnv="",temperature=0.1,maxTokens=1024)
            self.assertEqual(send_to(c,sid,{"type":"saveModel","model":model,"makeDefault":False}).status_code,200)
            default_model=os.getenv("OPENBOT_MODEL")
            grace=dict(name="Grace",role="后端工程师",prompt="GRACE_PROMPT: 使用严格模式",color="#ff8836",shape="gem",enabled=True,modelId="fixture-alt")
            created=save_agent(c,sid,grace)
            self.assertEqual(created.status_code,200,created.text)
            grace=created.json()["agent"]
            self.assertEqual(grace["id"],17)
            for preset in get_space(c,sid)["crew"][:16]:
                if preset["enabled"]:
                    self.assertEqual(save_agent(c,sid,dict(preset,enabled=False)).status_code,200)

            self.assertEqual(send_to(c,sid,{"type":"create","title":"跟随员工任务","category":"Feature","source":"proj",
                "priority":"high","useAgentModel":True,"modelId":"agent"}).status_code,200)
            before=len(model_calls)
            self.assertEqual(send_to(c,sid,{"type":"pause","paused":True}).status_code,200)
            t1=wait_phase(c,1,"review",sid=sid)
            self.assertFalse(t1.get("error"))
            self.assertEqual(t1["agent"],17)
            self.assertIs(t1["useAgentModel"],True)
            # Four relay stations, each one claim: the only enabled employee runs them all.
            self.assertEqual(t1["attempt"],4)
            self.assertEqual(t1["workers"],[17]*4)
            self.assertEqual(t1["model"]["id"],"fixture-alt")
            self.assertEqual(len(calls)-base,4)
            for message in calls[base:base+4]:
                self.assertIn("Grace",message)
                self.assertIn("GRACE_PROMPT: 使用严格模式",message)
            self.assertEqual(model_calls[before:],[alt]*4)
            events=[e for e in get_space(c,sid)["events"] if e["taskId"]==1 and e["phase"]!="queue"]
            self.assertTrue(events)
            self.assertEqual({e["agent"] for e in events},{17})

            self.assertEqual(send_to(c,sid,{"type":"removeAgent","id":17}).status_code,409)
            self.assertEqual(send_to(c,sid,{"type":"pause","paused":False}).status_code,200)
            self.assertEqual(send_to(c,sid,{"type":"create","title":"等待空位","category":"Feature","source":"proj"}).status_code,200)
            time.sleep(1.2)
            queued=task_in(c,sid,2)
            self.assertEqual(queued["phase"],"queue")
            self.assertNotIn("agent",queued)

            # Clearing the preferred model makes a follow-agent task fall back to the workspace default.
            updated=save_agent(c,sid,dict(grace,modelId=""))
            self.assertEqual(updated.status_code,200,updated.text)
            approved=send_to(c,sid,{"type":"approve","id":1,"version":t1["version"]})
            self.assertEqual(approved.status_code,200,approved.text)
            done=task_in(c,sid,1)
            self.assertEqual(done["phase"],"done")
            self.assertEqual(get_space(c,sid)["totals"][17],1)
            delivery=get_space(c,sid)["repos"]["proj"]["pending"][0]
            self.assertEqual(delivery["taskId"],1)
            self.assertEqual(delivery["author"],"Grace")
            self.assertLessEqual({"src/add.js","src/add.py","README.md"},{f["path"] for f in delivery["files"]})
            self.assertEqual(delivery["workspaceError"],"")
            self.assertTrue((server.DATA/"workspaces"/sid/"src"/"add.js").is_file())
            before=len(model_calls)
            self.assertEqual(send_to(c,sid,{"type":"pause","paused":True}).status_code,200)
            t2=wait_phase(c,2,"review",sid=sid)
            self.assertEqual(t2["agent"],17)
            self.assertEqual(t2["model"]["id"],"configured")
            self.assertEqual(model_calls[before:],[default_model]*4)
            self.assertIn("GRACE_PROMPT: 使用严格模式",calls[before])
            self.assertIn("Grace",calls[before])

            # Tasks not following the agent keep the model chosen when the task was created or edited.
            self.assertEqual(send_to(c,sid,{"type":"create","title":"指定模型任务","category":"Feature","source":"proj",
                "priority":"low","modelId":"fixture-alt","useAgentModel":False}).status_code,200)
            self.assertEqual(send_to(c,sid,{"type":"approve","id":2,"version":t2["version"]}).status_code,200)
            self.assertEqual(get_space(c,sid)["totals"][17],2)
            before=len(model_calls)
            t3=wait_phase(c,3,"review",sid=sid)
            self.assertEqual(t3["agent"],17)
            self.assertIs(t3["useAgentModel"],False)
            self.assertEqual(t3["model"]["id"],"fixture-alt")
            self.assertEqual(model_calls[before:],[alt]*4)

            # Disabling an employee keeps the running task, releases no new work and non-queue edits stop following the agent.
            self.assertEqual(save_agent(c,sid,dict(grace,enabled=False,modelId="")).status_code,200)
            edited=send_to(c,sid,{"type":"edit","id":3,"version":t3["version"],"title":"改为默认模型","description":"",
                "acceptance":"","category":"Feature","source":"proj","priority":"normal","modelId":"configured","useAgentModel":True})
            self.assertEqual(edited.status_code,200,edited.text)
            t3b=task_in(c,sid,3)
            self.assertEqual(t3b["phase"],"queue")
            self.assertNotIn("agent",t3b)
            self.assertIs(t3b["useAgentModel"],False)
            self.assertEqual(t3b["model"]["id"],"configured")
            edited=send_to(c,sid,{"type":"edit","id":3,"version":t3b["version"],"title":"改回跟随","description":"",
                "acceptance":"","category":"Feature","source":"proj","priority":"normal","modelId":"agent","useAgentModel":True})
            self.assertEqual(edited.status_code,200,edited.text)
            t3c=task_in(c,sid,3)
            self.assertEqual(t3c["phase"],"queue")
            self.assertIs(t3c["useAgentModel"],True)
            self.assertEqual(t3c["model"]["id"],"configured")
            time.sleep(1.2)
            self.assertEqual(task_in(c,sid,3)["phase"],"queue")

            # Archiving preserves history and counts; the remaining queue task is not claimed without an enabled employee.
            self.assertEqual(send_to(c,sid,{"type":"removeAgent","id":17}).status_code,200)
            s=get_space(c,sid)
            self.assertTrue(s["crew"][17]["archived"])
            self.assertEqual(s["crew"][17]["name"],"Grace")
            self.assertEqual(s["totals"][17],2)
            self.assertEqual(len(s["crew"]),18)
            self.assertEqual(sorted(t["id"] for t in s["tasks"] if t["phase"]=="done"),[1,2])
            self.assertEqual({t["agent"] for t in s["tasks"] if t["phase"]=="done"},{17})
            self.assertEqual(task_in(c,sid,3)["phase"],"queue")
            self.assertEqual(len(calls)-base,12)

            # Removing a preferred model clears it from employees so they fall back to the workspace default.
            other=save_agent(c,sid,dict(name="Lin",role="",prompt="",color="#13ce92",shape="orb",enabled=False,modelId="fixture-alt"))
            self.assertEqual(other.status_code,200,other.text)
            self.assertEqual(other.json()["agent"]["id"],18)
            self.assertEqual(send_to(c,sid,{"type":"removeModel","id":"fixture-alt"}).status_code,200)
            self.assertNotIn("fixture-alt",[m["id"] for m in get_space(c,sid)["models"]])
            self.assertEqual(get_space(c,sid)["crew"][18]["modelId"],"")

    def test_github_token_settings(self):
        token_url="/api/v1/github/token"
        with TestClient(server.app,base_url=url) as c:
            state=c.get(token_url).json()
            self.assertTrue(state["configured"])
            self.assertEqual(state["source"],"env")
            self.assertNotIn(os.getenv("GITHUB_TOKEN"),json.dumps(state))

            for bad in ({"token":"  "},{"token":"short"},{"token":"has space inside"},{"token":123},{}):
                self.assertEqual(c.put(token_url,json=bad).status_code,422)

            secret="ghp_saved_"+"a"*24
            r=c.put(token_url,json={"token":secret})
            self.assertEqual(r.status_code,200,r.text)
            state=r.json()
            self.assertTrue(state["configured"])
            self.assertEqual(state["source"],"saved")
            self.assertEqual(state["masked"],secret[:4]+"…"+secret[-4:])
            self.assertNotIn(secret,json.dumps(state))
            self.assertEqual((server.DATA/"github.token").read_text(encoding="utf-8"),secret)
            self.assertEqual(server.github_token(),secret)

            r=c.delete(token_url)
            self.assertEqual(r.status_code,200,r.text)
            self.assertEqual(r.json()["source"],"env")
            self.assertFalse((server.DATA/"github.token").exists())
            self.assertEqual(c.delete(token_url).status_code,200)
            self.assertEqual(server.github_token(),os.getenv("GITHUB_TOKEN"))

    def test_project_path_safety(self):
        sid="safety"
        good=answers[1]
        try:
            with TestClient(server.app,base_url=url) as c:
                added=send(c,{"type":"addWorkspace","workspace":{"id":sid,"name":"安全测试"},"sources":["proj"]})
                self.assertEqual(added.status_code,200,added.text)
                # A new workspace is already unpaused; the pause command toggles.
                for bad_path in ("../evil.js","node_modules/pkg/index.js",".hidden/x.js"):
                    answers[1]=json.dumps({"files":[{"path":bad_path,"content":"export const x=1\n"}],"summary":"x"})
                    created=send_to(c,sid,{"type":"create","title":"非法路径","category":"Feature","source":"proj"})
                    self.assertEqual(created.status_code,200,created.text)
                    t=wait_phase(c,created.json()["id"],"fix",sid=sid)
                    self.assertIn("路径",t["error"])
                    self.assertNotIn("files",t)
                    # A failed dev stage only makes two model calls; pad to keep the four-call fixture cycle aligned.
                    calls.extend(["PAD","PAD"])
                    model_calls.extend(["pad","pad"])
                self.assertFalse((server.DATA/"workspaces"/"evil.js").exists())
                self.assertEqual(list((server.DATA/"workspaces"/sid).iterdir()),[])
        finally:
            answers[1]=good

    def test_service(self):
        base=len(calls)
        with TestClient(server.app,base_url=url) as c:
            self.assertEqual(c.get(path+"/factory",headers={"Origin":"https://example.org"}).status_code,403)
            self.assertEqual(send(c,{"type":"pause","paused":False}).status_code,200)
            create=dict(type="create",title="实现加法",category="Feature",source="本地项目")
            self.assertEqual(send(c,create,"create").json()["id"],1)
            self.assertEqual(send(c,create,"create").json()["id"],1)
            self.assertEqual(send(c,dict(create,title="变化"),"create").status_code,409)
            self.assertEqual(send(c,dict(create,title=" ")).status_code,422)
            self.assertEqual(snapshot(c)["tasks"][0]["phase"],"queue")
            self.assertEqual(send(c,{"type":"pause","paused":True}).status_code,200)
            initial=snapshot(c)
            self.assertEqual([a["name"] for a in initial["crew"]],DEFAULT_NAMES)
            self.assertEqual(initial["totals"],[0]*16)
            t=ready(c)
            self.assertEqual(len(calls)-base,4)
            self.assertEqual(t["phase"],"review")
            # The four stations are relayed to four different employees in order.
            self.assertEqual(t["workers"],[0,1,2,3])
            self.assertEqual(t["agent"],3)
            self.assertIn("DEV_ASSIGN",calls[base+1])
            self.assertIn("QA_ASSIGN",calls[base+2])
            self.assertIn("return a+b",calls[base+2])
            self.assertIn("QA_REPORT",calls[base+3])
            self.assertIn("语法检查",t["checks"])
            approve=dict(type="approve",id=1,version=t["version"])
            self.assertEqual(send(c,dict(approve,type="retryStep",stage="plan",reason="请再次核查")).status_code,200)
            self.assertEqual(send(c,approve).status_code,409)
            t=ready(c)
            self.assertEqual(t["phase"],"review")
            # Explicit replanning starts with fresh instructions.
            self.assertEqual(t["workers"],[4,5,6,7])
            self.assertEqual(t["agent"],7)
            self.assertIn("请再次核查",calls[base+4])
            self.assertNotIn('"previous": [{"path"',calls[base+4])
            approve["version"]=t["version"]
            with ThreadPoolExecutor(2) as pool:
                codes=list(pool.map(lambda _:send(c,approve).status_code,range(2)))
            self.assertEqual(sorted(codes),[200,409])
            self.assertEqual(snapshot(c)["totals"],totals(0,0,0,0,0,0,0,1))
            entry=snapshot(c)["repos"]["本地项目"]["pending"][0]
            self.assertEqual(entry["taskId"],1)
            self.assertEqual(entry["workspaceError"],"")
            self.assertEqual(set(entry["workspaceFiles"]),{f["path"] for f in entry["files"]})
            # Rework rewrote identical content, but the delivery diff stays relative to the task start.
            self.assertTrue(all(l.startswith("+") for f in entry["files"] for l in f["lines"]))
            saved=server.DATA/"workspaces"/"main"/"src"/"add.js"
            self.assertTrue(saved.is_file())
            self.assertIn("return a+b",saved.read_text(encoding="utf-8"))
            self.assertFalse((server.DATA/"workspaces"/"main"/"deliveries").exists())
            answers[2]='{"passed":false,"report":"不符合条件"}'
            send(c,create)
            t=ready(c)
            self.assertFalse(t.get("recommended"))
            self.assertEqual(t["id"],2)
            self.assertEqual(t["workers"],[8,9,10,11])
            self.assertEqual(t["agent"],11)
            self.assertEqual(t["phase"],"review")
            self.assertFalse(t.get("error"))

            answers[2]='{"passed":true,"report":"QA_REPORT: 加法符合要求"}'
            self.assertFalse(snapshot(c)["auto"])
            # Auto-approval is a real switch now; a stale view of it is still rejected.
            self.assertEqual(send(c,{"type":"auto","auto":True}).status_code,409)
            self.assertEqual(send(c,create).status_code,200)
            t3=wait_phase(c,3,"review")
            self.assertEqual(send(c,dict(approve,id=3,version=t3["version"])).status_code,200)
            t3=wait_phase(c,3,"done")
            self.assertEqual(t3["phase"],"done")
            self.assertEqual(t3["workers"],[12,13,14,15])
            self.assertEqual(t3["agent"],15)
            self.assertEqual(snapshot(c)["totals"],totals(0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1))
            repo=snapshot(c)["repos"]["本地项目"]
            self.assertEqual([e["taskId"] for e in repo["pending"]],[3,1])

            self.assertFalse(snapshot(c)["auto"])
            self.assertEqual(send(c,create).status_code,200)
            t4=wait_phase(c,4,"review")
            self.assertEqual(t4["phase"],"review")
            # Rotation continues across tasks: the relay wraps around the roster.
            self.assertEqual(t4["workers"],[0,1,2,3])
            self.assertEqual(t4["agent"],3)
            time.sleep(1.0)
            self.assertEqual(task_of(c,4)["phase"],"review")

            github={"repository":"https://github.com/acme/demo.git","branch":"main",
                    "auto":True,"manualOnly":False,"template":"feat: {title} (#{id})"}
            bad_branch=dict(github,branch="bad..branch")
            self.assertEqual(send(c,{"type":"saveGithub","project":"本地项目","config":bad_branch}).status_code,422)
            self.assertEqual(send(c,{"type":"saveGithub","project":"本地项目","config":dict(github,repository="not-a-repo")}).status_code,422)
            missing=send(c,{"type":"saveGithub","project":"本地项目","config":dict(github,repository="acme/missing")})
            self.assertEqual(missing.status_code,422)
            self.assertIn("不存在",missing.json()["detail"])
            self.assertTrue(any(p=="/repos/acme/missing" for m,p,_ in gh_calls if m=="GET"))
            connected=send(c,{"type":"saveGithub","project":"本地项目","config":github})
            self.assertEqual(connected.status_code,200,connected.text)
            self.assertTrue(snapshot(c)["githubReady"])
            self.assertEqual(snapshot(c)["repos"]["本地项目"]["github"]["repository"],"acme/demo")

            self.assertEqual(send(c,dict(type="approve",id=4,version=t4["version"])).status_code,200)
            repo=snapshot(c)["repos"]["本地项目"]
            self.assertEqual(len(repo["history"]),1,repo)
            self.assertEqual(repo["history"][0]["message"],"feat: 实现加法 (#4)")
            self.assertTrue(repo["history"][0]["pushed"])
            self.assertEqual(repo["history"][0]["target"],{"repository":"acme/demo","branch":"main"})
            self.assertEqual([e["taskId"] for e in repo["pending"]],[3,1])
            self.assertEqual(repo["history"][0]["author"],"Bartek")
            self.assertEqual(snapshot(c)["totals"],totals(0,0,0,1,0,0,0,1,0,0,0,0,0,0,0,1))
            patch=[x for x in gh_calls if x[0]=="PATCH" and x[1]=="/repos/acme/demo/git/refs/heads/main"]
            self.assertEqual(len(patch),1)
            self.assertEqual(patch[0][2]["sha"],repo["history"][0]["id"])

            before=len(gh_calls)
            self.assertEqual(send(c,{"type":"saveGithub","project":"本地项目","config":dict(github,auto=False)}).status_code,200)
            self.assertEqual(len(gh_calls),before)
            self.assertEqual(send(c,create).status_code,200)
            t5=wait_phase(c,5,"review")
            self.assertEqual(t5["phase"],"review")
            self.assertEqual(t5["workers"],[4,5,6,7])
            self.assertEqual(send(c,dict(type="approve",id=5,version=t5["version"])).status_code,200)
            repo=snapshot(c)["repos"]["本地项目"]
            self.assertEqual(len(repo["history"]),1)
            self.assertEqual([e["taskId"] for e in repo["pending"]],[5,3,1])

            entry5=next(e for e in repo["pending"] if e["taskId"]==5)
            paths5=[f["path"] for f in entry5["files"]]
            self.assertEqual(len(paths5),4)
            committed=send(c,{"type":"commitRepo","project":"本地项目","paths":[paths5[0]],"message":"chore: 交付任务 5（部分文件）"})
            self.assertEqual(committed.status_code,200,committed.text)
            commit=committed.json()["commit"]
            repo=snapshot(c)["repos"]["本地项目"]
            self.assertTrue(commit["pushed"])
            self.assertEqual(repo["history"][0]["id"],commit["id"])
            self.assertEqual(repo["history"][0]["taskIds"],[5])
            self.assertEqual([f["path"] for f in repo["history"][0]["files"]],[paths5[0]])
            # Partial selection keeps the remaining project files pending.
            self.assertEqual([e["taskId"] for e in repo["pending"]],[5,3,1])
            self.assertEqual([f["path"] for f in repo["pending"][0]["files"]],paths5[1:])
            blobs=[p for m,q,p in gh_calls if m=="POST" and q=="/repos/acme/demo/git/blobs"]
            self.assertEqual(blobs[-1]["content"],next(f["content"] for f in entry5["files"] if f["path"]==paths5[0]))
            rest=send(c,{"type":"commitRepo","project":"本地项目","paths":paths5[1:],"message":"chore: 交付任务 5（其余文件）"})
            self.assertEqual(rest.status_code,200,rest.text)
            repo=snapshot(c)["repos"]["本地项目"]
            self.assertEqual([e["taskId"] for e in repo["pending"]],[3,1])

            paths3=[f["path"] for f in repo["pending"][0]["files"]]
            gh_state["fail_push"]=True
            failed=send(c,{"type":"commitRepo","project":"本地项目","paths":paths3,"message":"chore: 交付任务 3"})
            self.assertEqual(failed.status_code,502)
            self.assertIn("推送 GitHub 失败",failed.json()["detail"])
            repo=snapshot(c)["repos"]["本地项目"]
            self.assertEqual([e["taskId"] for e in repo["pending"]],[3,1])
            self.assertEqual(len(repo["history"]),3)
            gh_state["fail_push"]=False
            retried=send(c,{"type":"commitRepo","project":"本地项目","paths":paths3,"message":"chore: 交付任务 3"})
            self.assertEqual(retried.status_code,200,retried.text)
            repo=snapshot(c)["repos"]["本地项目"]
            self.assertEqual([e["taskId"] for e in repo["pending"]],[1])
            self.assertEqual(len(repo["history"]),4)

            self.assertEqual(send(c,{"type":"saveGithub","project":"本地项目","config":None}).status_code,200)
            self.assertIsNone(snapshot(c)["repos"]["本地项目"]["github"])
            self.assertEqual(len(snapshot(c)["repos"]["本地项目"]["history"]),4)
            self.assertEqual(send(c,create).status_code,200)
            t6=wait_phase(c,6,"review")
            self.assertEqual(t6["phase"],"review")
            # Task 2 awaits a human decision, leaving employee 11 available.
            self.assertEqual(t6["workers"],[8,9,10,11])
            self.assertEqual(send(c,dict(type="approve",id=6,version=t6["version"])).status_code,200)
            repo=snapshot(c)["repos"]["本地项目"]
            self.assertEqual([e["taskId"] for e in repo["pending"]],[6,1])
            local=send(c,{"type":"commitRepo","project":"本地项目","paths":[f["path"] for f in repo["pending"][0]["files"]],"message":"docs: 本地交付"})
            self.assertEqual(local.status_code,200,local.text)
            local_commit=local.json()["commit"]
            self.assertFalse(local_commit["pushed"])
            self.assertIsNone(local_commit["target"])
            self.assertEqual(len(snapshot(c)["repos"]["本地项目"]["history"]),5)
            self.assertEqual([e["taskId"] for e in snapshot(c)["repos"]["本地项目"]["pending"]],[1])
            self.assertEqual(snapshot(c)["totals"],totals(0,0,0,1,0,0,0,2,0,0,0,1,0,0,0,1))
        with TestClient(server.app,base_url=url) as c:
            self.assertEqual(snapshot(c)["totals"],totals(0,0,0,1,0,0,0,2,0,0,0,1,0,0,0,1))
            self.assertEqual(c.get(path+"/tasks/1").json()["task"]["phase"],"done")
            self.assertEqual(len(snapshot(c)["repos"]["本地项目"]["history"]),5)

    def test_workspace_directory(self):
        sid="dirs"
        answers[2]='{"passed":true,"report":"QA_REPORT: 目录测试通过"}'
        with tempfile.TemporaryDirectory() as custom:
            custom_path=Path(custom).resolve()
            files_url=space_path(sid)+"/files"
            def configure(directory):
                return send_to(c,sid,{"type":"configure","sources":["proj"],
                    "workspace":{"id":sid,"name":"目录测试","description":"","directory":directory}})
            with TestClient(server.app,base_url=url) as c:
                added=send(c,{"type":"addWorkspace","workspace":{"id":sid,"name":"目录测试"},"sources":["proj"]})
                self.assertEqual(added.status_code,200,added.text)
                self.assertEqual(send_to(c,sid,{"type":"pause","paused":False}).status_code,200)
                s=get_space(c,sid)
                self.assertEqual(s["workspace"]["directory"],"")
                self.assertTrue(s["directoryManaged"])
                self.assertEqual(s["directoryPath"],str((server.DATA/"workspaces"/sid).resolve()))
                managed=Path(s["directoryPath"])
                self.assertTrue(managed.is_dir())

                # Managed directory uploads: conflict protection, overwrite, path validation, delete and listing.
                r=c.put(files_url,params={"path":"src/hello.py"},content=b"print('hello')\n")
                self.assertEqual(r.status_code,200,r.text)
                r=c.put(files_url,params={"path":"src/hello.py"},content=b"changed")
                self.assertEqual(r.status_code,409)
                self.assertIn("文件已存在",r.json()["detail"])
                r=c.put(files_url,params={"path":"src/hello.py","overwrite":1},content=b"print('changed')\n")
                self.assertEqual(r.status_code,200,r.text)
                self.assertEqual((managed/"src"/"hello.py").read_text(encoding="utf-8"),"print('changed')\n")
                self.assertEqual(c.put(files_url,params={"path":"temp/remove.txt"},content=b"bye").status_code,200)
                self.assertEqual(c.delete(files_url,params={"path":"temp/remove.txt"}).status_code,200)
                self.assertFalse((managed/"temp"/"remove.txt").exists())
                self.assertEqual(c.delete(files_url,params={"path":"temp/remove.txt"}).status_code,404)
                for bad in ["../evil.txt","a/../../evil.txt","/abs.txt","C:/x.txt","a//b.txt",".git/config","a\\..\\b.txt","CON.txt","bad."]:
                    r=c.put(files_url,params={"path":bad},content=b"x")
                    self.assertEqual(r.status_code,422,(bad,r.text))
                listing=c.get(files_url).json()
                self.assertEqual([f["path"] for f in listing["files"]],["src/hello.py"])
                self.assertTrue(listing["managed"])
                self.assertTrue(listing["exists"])

                # Invalid custom directories are rejected without changing the workspace.
                self.assertEqual(configure("relative/dir").status_code,422)
                self.assertEqual(configure(str(custom_path/"missing")).status_code,422)
                blocker=custom_path/"blocker.txt"
                blocker.write_text("x",encoding="utf-8")
                self.assertEqual(configure(str(blocker)).status_code,422)
                self.assertTrue(get_space(c,sid)["directoryManaged"])

                (custom_path/"README.md").write_text("CUSTOM_README_MARKER 项目说明",encoding="utf-8")
                (custom_path/".env").write_text("SECRET_TOKEN=do-not-send",encoding="utf-8")
                (custom_path/"src").mkdir()
                (custom_path/"src"/"app.py").write_text("CUSTOM_APP_MARKER = 1\n",encoding="utf-8")
                (custom_path/"src"/"add.py").write_text("def add(a, b):\n    return a - b\n",encoding="utf-8")
                (custom_path/"src"/".hidden.py").write_text("HIDDEN_MARKER",encoding="utf-8")
                (custom_path/"node_modules"/"pkg").mkdir(parents=True)
                (custom_path/"node_modules"/"pkg"/"index.js").write_text("IGNORED_NODE_MODULE_MARKER",encoding="utf-8")
                (custom_path/"deliveries").mkdir()
                (custom_path/"deliveries"/"old.md").write_text("OLD_DELIVERY_MARKER",encoding="utf-8")
                (custom_path/"logo.bin").write_bytes(b"\x00\x01BINARY_MARKER")
                (custom_path/".git").mkdir()
                (custom_path/".git"/"config").write_text("GIT_SECRET_MARKER",encoding="utf-8")

                res=configure(str(custom_path))
                self.assertEqual(res.status_code,200,res.text)
                s=get_space(c,sid)
                self.assertEqual(s["workspace"]["directory"],str(custom_path))
                self.assertEqual(s["directoryPath"],str(custom_path))
                self.assertFalse(s["directoryManaged"])
                self.assertTrue(s["directoryExists"])

                r=c.put(files_url,params={"path":"uploads/notes.txt"},content=b"UPLOADED_NOTE_MARKER\n")
                self.assertEqual(r.status_code,200,r.text)
                self.assertEqual((custom_path/"uploads"/"notes.txt").read_bytes(),b"UPLOADED_NOTE_MARKER\n")
                listing=c.get(files_url).json()
                self.assertFalse(listing["managed"])
                self.assertEqual(listing["path"],str(custom_path))
                listed=[f["path"] for f in listing["files"]]
                self.assertIn("uploads/notes.txt",listed)
                self.assertIn("README.md",listed)
                self.assertIn("src/app.py",listed)
                self.assertFalse(any(p.startswith(("node_modules/",".git/")) for p in listed))

                # Task execution reads project files as reference context, skipping secrets, binaries and heavy folders.
                base=len(calls)
                self.assertEqual(send_to(c,sid,{"type":"create","title":"读取目录上下文","category":"Feature","source":"proj",
                    "description":"","acceptance":"列出说明"}).status_code,200)
                self.assertEqual(task_in(c,sid,1)["phase"],"queue")
                self.assertEqual(send_to(c,sid,{"type":"pause","paused":True}).status_code,200)
                t1=wait_phase(c,1,"review",sid=sid)
                # Four stations relayed through four different employees.
                self.assertEqual(t1["workers"],[0,1,2,3])
                self.assertEqual(t1["agent"],3)
                self.assertFalse(t1.get("error"))
                self.assertEqual(len(calls)-base,4)
                prompts="\n".join(calls[base:base+4])
                self.assertIn("CUSTOM_README_MARKER",prompts)
                self.assertIn("CUSTOM_APP_MARKER",prompts)
                self.assertIn("UPLOADED_NOTE_MARKER",prompts)
                self.assertIn("项目目录：",prompts)
                self.assertIn(custom_path.name,prompts)
                for marker in ("SECRET_TOKEN","GIT_SECRET_MARKER","IGNORED_NODE_MODULE_MARKER","OLD_DELIVERY_MARKER","BINARY_MARKER","HIDDEN_MARKER"):
                    self.assertNotIn(marker,prompts)

                # Work happens in the workspace: project files land in the bound directory during the run.
                self.assertTrue((custom_path/"src"/"add.js").is_file())
                self.assertLessEqual({"src/add.js","src/add.py","README.md"},{f["path"] for f in t1["files"]})
                add_py=next(f for f in t1["files"] if f["path"]=="src/add.py")
                self.assertTrue(any(l.startswith("-") for l in add_py["lines"]))
                self.assertTrue(any(l.startswith("+") for l in add_py["lines"]))
                self.assertEqual((custom_path/"src"/"add.py").read_text(encoding="utf-8"),add_py["content"])

                # Approval delivers the project files themselves, not a Markdown record.
                res=send_to(c,sid,{"type":"approve","id":1,"version":t1["version"]})
                self.assertEqual(res.status_code,200,res.text)
                entry=get_space(c,sid)["repos"]["proj"]["pending"][0]
                self.assertEqual(entry["taskId"],1)
                self.assertEqual(entry["workspaceError"],"")
                self.assertEqual(set(entry["workspaceFiles"]),{f["path"] for f in entry["files"]})
                for f in entry["files"]:
                    target=custom_path/f["path"]
                    self.assertTrue(target.is_file())
                    self.assertEqual(target.read_text(encoding="utf-8"),f["content"])
                self.assertEqual([p.name for p in (custom_path/"deliveries").iterdir()],["old.md"])

            # The directory binding and files persist across restarts.
            with TestClient(server.app,base_url=url) as c:
                s=get_space(c,sid)
                self.assertEqual(s["workspace"]["directory"],str(custom_path))
                self.assertEqual(s["directoryPath"],str(custom_path))
                self.assertTrue((custom_path/"uploads"/"notes.txt").is_file())
                self.assertTrue((custom_path/"src"/"add.js").is_file())

                # A removed custom directory is reported explicitly and never silently recreated.
                shutil.rmtree(custom_path)
                listing=c.get(files_url).json()
                self.assertFalse(listing["exists"])
                self.assertEqual(c.put(files_url,params={"path":"x.txt"},content=b"x").status_code,422)
                self.assertFalse(custom_path.exists())

                # Switching back to an empty directory restores the managed directory.
                res=configure("")
                self.assertEqual(res.status_code,200,res.text)
                s=get_space(c,sid)
                self.assertTrue(s["directoryManaged"])
                self.assertTrue(Path(s["directoryPath"]).is_dir())
                r=c.put(files_url,params={"path":"restored.txt"},content=b"ok")
                self.assertEqual(r.status_code,200,r.text)
                self.assertTrue((managed/"restored.txt").is_file())

if __name__=="__main__":
    unittest.main()
