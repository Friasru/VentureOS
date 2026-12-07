-- promo_v5 director. Play-time only (Client datamodel); every change is local and gone when play stops.
-- Paste once per playtest (after avatar_v5.server.luau; it runs V5.setup()), then _G.V5.run("A"|"B"|"C") per take,
-- polling _G.V5.report() in short execute_luau calls (a long blocking call times out). Take C: _G.V5.prewarm() ~8 s first.
-- Camera is rolled 90 degrees so the 9:16 frame uses the viewport's long side; build_promo_v5.py rotates it back.
-- Each take starts with a 0.25 s white flash; V5.log holds every shot's start (s) after the flash ends.
assert(game.GameId == 10779994829)
if _G.V5 and _G.V5.nkConn then _G.V5.nkConn:Disconnect() end -- re-paste safe
local Players, RS, TS = game:GetService("Players"), game:GetService("RunService"), game:GetService("TweenService")
local Lighting, SG = game:GetService("Lighting"), game:GetService("StarterGui")
local plr, cam = Players.LocalPlayer, workspace.CurrentCamera
local V = {PAD = 0.35}
-- one lighting look for every take, so the avatar reads the same with the lantern on or off (tuned by test capture)
V.LOOK = {amb = Color3.fromRGB(70, 70, 70), out = Color3.fromRGB(70, 70, 70), exp = 0}
_G.V5 = V
local G = 0.5 -- top of workspace.Ground
local ROLL = CFrame.Angles(0, 0, math.rad(90))
local v3 = Vector3.new
local function prog(u) u = math.clamp(u, 0, 1); return 0.5 * u + 0.25 * (1 - math.cos(math.pi * u)) end -- half linear, half ease: never parked
local function lerp(a, b, u) return a + (b - a) * u end
local function orbit(c, r, a0, a1, y0, y1, u)
  local a = math.rad(lerp(a0, a1, u))
  return CFrame.lookAt(v3(c.X + r * math.cos(a), lerp(y0, y1, u), c.Z + r * math.sin(a)), c)
end
local function dolly(p0, p1, t0, t1) return function(u) return CFrame.lookAt(lerp(p0, p1, u), lerp(t0, t1, u)) end end

function V.applyLook()
  Lighting.Ambient, Lighting.OutdoorAmbient, Lighting.ExposureCompensation = V.LOOK.amb, V.LOOK.out, V.LOOK.exp
end

function V.setup()
  assert(game.GameId == 10779994829)
  pcall(function() SG:SetCoreGuiEnabled(Enum.CoreGuiType.All, false) end)
  pcall(function() SG:SetCore("TopbarEnabled", false) end)
  for _, g in ipairs(plr.PlayerGui:GetChildren()) do if g:IsA("ScreenGui") and g.Name ~= "V5Flash" then g.Enabled = false end end
  Lighting.ClockTime = 17.9
  V.applyLook()
  local sp = workspace:FindFirstChild("SpawnLocation")
  if sp then sp.Transparency = 1; for _, d in ipairs(sp:GetDescendants()) do if d:IsA("Decal") then d.Transparency = 1 end end end
  for _, d in ipairs(workspace.Seeds:GetDescendants()) do
    if d:IsA("BasePart") then d.Transparency = 1 elseif d:IsA("Decal") or d:IsA("Texture") then d.Transparency = 1
    elseif d:IsA("ParticleEmitter") or d:IsA("Light") or d:IsA("BillboardGui") then d.Enabled = false end
  end
  local char = plr.Character
  V.char, V.hum, V.hrp = char, char.Humanoid, char.HumanoidRootPart
  V.hrpY = G + V.hum.HipHeight + V.hrp.Size.Y / 2
  V.neck = char.Head.Neck -- AnimationConstraint on this rig: C0 is read-only, so tilt via Transform after the animator
  V.nk = {p0 = 0, y0 = 0, p1 = 0, y1 = 0, t0 = 0, d = 1}
  if V.nkConn then V.nkConn:Disconnect() end
  V.nkConn = RS.PreSimulation:Connect(function()
    local k = V.nk; local u = math.clamp((os.clock() - k.t0) / k.d, 0, 1); u = (1 - math.cos(math.pi * u)) / 2
    local pch, yw = lerp(k.p0, k.p1, u), lerp(k.y0, k.y1, u)
    if pch ~= 0 or yw ~= 0 then V.neck.Transform = V.neck.Transform * CFrame.Angles(math.rad(pch), math.rad(yw), 0) end
  end)
  V.tracks = {}
  for _, n in ipairs({"wave", "point", "cheer", "laugh"}) do
    local tr = V.hum.Animator:LoadAnimation(char.Animate[n]:FindFirstChildOfClass("Animation"))
    tr.Priority = Enum.AnimationPriority.Action; tr.Looped = false
    V.tracks[n] = tr
  end
  V.light = workspace.SnowcapLantern.SnowcapLantern.GlowAttachment.BellLight
  V.snow = workspace.FlurryCloud.Snow
  local gui = plr.PlayerGui:FindFirstChild("V5Flash") or Instance.new("ScreenGui")
  gui.Name, gui.IgnoreGuiInset, gui.DisplayOrder, gui.Enabled = "V5Flash", true, 100, true
  local f = gui:FindFirstChild("F") or Instance.new("Frame")
  f.Name, f.Size, f.BackgroundColor3, f.BorderSizePixel, f.Visible, f.Parent = "F", UDim2.fromScale(1, 1), Color3.new(1, 1, 1), 0, false, gui
  gui.Parent = plr.PlayerGui
  V.flash = f
  pcall(function() RS:UnbindFromRenderStep("v5cam") end)
  RS:BindToRenderStep("v5cam", Enum.RenderPriority.Camera.Value + 1, function()
    if not V.camfn then return end
    cam.CameraType = Enum.CameraType.Scriptable -- the MCP resets it to Custom after each execute_luau
    cam.CFrame = V.camfn() * ROLL
  end)
  local idleKids = #char.Animate.idle:GetChildren()
  return ("setup ok hrpY=%.2f idleKids=%d tracks=%d"):format(V.hrpY, idleKids, 4)
end

-- character helpers
local function place(x, z, yawDeg)
  V.hum.WalkSpeed = 5
  V.hrp.AssemblyLinearVelocity = Vector3.zero
  V.hrp.CFrame = CFrame.new(x, V.hrpY, z) * CFrame.Angles(0, math.rad(yawDeg or 0), 0)
  V.hum:MoveTo(v3(x, G, z))
end
local function away() place(12, -45, 0) end -- behind every camera (all cameras sit at z > -17 looking +z)
local function walk(x, z) V.hum:MoveTo(v3(x, G, z)) end
local function emote(n) return function() V.tracks[n]:Play(0.15) end end
local function turn(yawDeg, d)
  return function()
    local from = V.hrp.CFrame
    local p = from.Position
    local to = CFrame.new(p) * CFrame.Angles(0, math.rad(yawDeg), 0)
    local t0 = os.clock()
    while os.clock() - t0 < d do V.hrp.CFrame = from:Lerp(to, (os.clock() - t0) / d); RS.Heartbeat:Wait() end
    V.hrp.CFrame = to
  end
end
local function neckNow()
  local k = V.nk; local u = math.clamp((os.clock() - k.t0) / k.d, 0, 1); u = (1 - math.cos(math.pi * u)) / 2
  return lerp(k.p0, k.p1, u), lerp(k.y0, k.y1, u)
end
local function neck(pitch, yaw, d)
  return function()
    local p0, y0 = neckNow()
    V.nk = {p0 = p0, y0 = y0, p1 = pitch, y1 = yaw or 0, t0 = os.clock(), d = d}
  end
end
local function nod() -- two small nods
  for _ = 1, 2 do neck(-12, 0, 0.15)(); task.wait(0.17); neck(0, 0, 0.15)(); task.wait(0.17) end
end
local function shake() -- head shake while still looking up
  for _, y in ipairs({16, -16, 12, 0}) do neck(24, y, 0.13)(); task.wait(0.14) end
end
-- lantern helpers (client-side visual of the ring: light on + snow on, same values the server script uses)
local function bright(b, d) return function() TS:Create(V.light, TweenInfo.new(d), {Brightness = b}):Play() end end
local function snowOn() V.snow.Rate = 50 end
local function snowOff() V.snow.Rate = 0; V.snow:Clear() end
local function lit() V.light.Brightness = 2; V.light.Range = 12 end -- builder's flurry value
local function flicker()
  for _, b in ipairs({0.5, 0.1, 0.8, 0.25, 0.6}) do V.light.Brightness = b; task.wait(0.12) end
end
local function pop() bright(2, 0.12)(); snowOn() end

local F = v3(12.4, 0, 0) -- friend's mark beside the lantern (lantern at 10,0,0)
local hrp = function() return V.hrp.Position end

V.takes = {
  A = { -- rest: no snow
    {id = 3, dur = 1.9, fov = 40, setup = function() away(); V.light.Brightness = 0; V.light.Range = 12; snowOff() end,
     ev = {{0.5, function() bright(2, 0.12)() end}},
     cam = dolly(v3(10.9, 4.5, -5.6), v3(10.5, 4.3, -3.7), v3(10, 4.1, 0), v3(10, 4.1, 0))},
    {id = 5, dur = 2.1, fov = 40, setup = function() away(); lit() end, ev = {{0.3, bright(0, 1.3)}},
     cam = dolly(v3(11, 4.8, -6.2), v3(11, 2.4, -5.4), v3(10, 4.2, 0), v3(10, 1.6, 0))},
    {id = 6, dur = 2.5, fov = 40, setup = function() place(12.4, 13, 0); walk(12.4, 3.5) end, ev = {{0.55, emote("wave")}},
     cam = function(u) local z = hrp().Z; return CFrame.lookAt(v3(11.6, 4.3, z - 6.5 - 1.2 * u), v3(12.4, 4.4, z)) end},
    {id = 7, dur = 2.8, fov = 40, setup = function() place(F.X, F.Z, 0) end, ev = {{0.5, neck(28, 0, 0.5)}, {1.85, shake}},
     cam = dolly(v3(12.9, 1.5, -6.0), v3(12.6, 1.7, -4.8), v3(12.4, 4.6, 0), v3(12.4, 5.2, 0))},
    {id = 8, dur = 3.2, fov = 40, setup = function() place(16.8, 1.2, 75); walk(12.5, 0) end,
     ev = {{1.05, turn(116, 0.25)}, {1.35, emote("point")}}, -- yaw 116: faces the lantern, right arm on the far (-z) side
     cam = function(u) local x = hrp().X -- aim between the walker and the lantern (take R)
       return CFrame.lookAt(v3(17.4, 3.9, 9.0):Lerp(v3(13.8, 3.8, 8.2), u), v3((x + 10) / 2 + 0.6, 3.6, 0)) end},
    {id = 9, dur = 1.8, fov = 44, setup = function() place(F.X, F.Z, 0) end,
     cam = dolly(v3(8.5, 3.6, -9.5), v3(10.5, 3.4, -9.8), v3(11.3, 3, 0), v3(11.3, 3, 0))},
    {id = 10, dur = 1.8, fov = 40, setup = function() place(F.X, F.Z, 180) end, ev = {{0.1, turn(116, 0.25)}, {0.3, emote("point")}},
     cam = dolly(v3(13.4, 4.0, 8.4), v3(13.0, 4.1, 7.2), v3(11.4, 3.8, 0), v3(11.4, 3.8, 0))},
    {id = 11, dur = 1.7, fov = 40, setup = function() place(F.X, F.Z, 0) end, ev = {{0.6, nod}},
     cam = dolly(v3(12.55, 5.0, -3.4), v3(12.45, 5.0, -2.5), v3(12.4, 4.95, 0), v3(12.4, 4.95, 0))},
    {id = 12, dur = 3.2, fov = 42, setup = function() place(11.8, 0, -90); walk(15.2, 0) end,
     ev = {{0.85, function() walk(11.6, 0) end}, {1.75, function() walk(14.6, 0) end}, {2.55, function() walk(12.4, 0) end}},
     cam = function(u) return orbit(v3(13.2, 3.0, 0), 8.5, 250, 290, 4.2, 4.2, u) end},
  },
  B = { -- the ring: light wakes, he rings, snow arrives
    {id = 13, dur = 2.3, fov = 40, setup = function() away(); V.light.Brightness = 0; V.light.Range = 12; snowOff() end,
     ev = {{0.6, flicker}},
     cam = function(u) return orbit(v3(10, 4.1, 0), 4.2, 255, 285, 4.5, 4.3, u) end},
    {id = 14, dur = 2.1, fov = 40, setup = function() place(11.9, -0.3, 160); V.light.Brightness = 0.3 end,
     ev = {{0.15, turn(116, 0.25)}, {0.4, emote("point")}, {1.1, pop}}, -- low angle from +z: face, light pop and sky all in frame
     cam = dolly(v3(12.2, 1.8, 8.6), v3(11.9, 2.1, 7.4), v3(10.9, 4.6, 0), v3(10.9, 5.8, 0))},
    {gap = 4.0, setup = function() place(F.X, F.Z, 0) end}, -- snow falls to head height; not used in the edit
    {id = 15, dur = 2.3, fov = 44, setup = function() place(F.X, F.Z, 0) end, ev = {{0.0, neck(22, 0, 0.6)}},
     cam = dolly(v3(12.7, 3.4, -6.4), v3(12.6, 4.0, -5.6), v3(12.4, 13, 3), v3(12.4, 4.0, 0))},
    {id = 16, dur = 1.8, fov = 42, setup = function() place(F.X, F.Z, 0) end, ev = {{0.05, emote("cheer")}},
     cam = function(u) return orbit(v3(12.0, 3.4, 0), 6.2, 240, 300, 3.9, 3.9, u) end},
    {id = 17, dur = 1.7, fov = 50, ev = {{0.0, neck(20, 0, 0.5)}},
     cam = dolly(v3(12, 3.0, -12), v3(12, 7.8, -14.5), v3(11.4, 2.8, 0), v3(11.4, 2.2, 0))},
    {id = 18, dur = 1.9, fov = 40, setup = function() place(F.X, F.Z, 0) end,
     cam = dolly(v3(12.55, 5.0, -3.1), v3(12.45, 5.0, -2.2), v3(12.4, 4.95, 0), v3(12.4, 4.95, 0))},
    {id = 19, dur = 2.2, fov = 40, ev = {{0.25, neck(32, 0, 0.8)}},
     cam = dolly(v3(12.6, 4.6, -3.3), v3(12.5, 5.6, -2.6), v3(12.4, 4.95, 0), v3(12.4, 11, 2.5))},
  },
  C = { -- snow already falling, lantern lit (run V.prewarm() ~7 s before)
    {id = 1, dur = 2.2, fov = 42, setup = function() place(F.X, F.Z, 0) end, ev = {{0.0, emote("cheer")}},
     cam = dolly(v3(14.6, 3.3, -8.6), v3(12.7, 4.0, -5.0), v3(11.5, 3.6, 0), v3(11.4, 3.8, 0))},
    {id = 2, dur = 2.1, fov = 40, setup = away, cam = function(u) return orbit(v3(10, 4.1, 0), 3.6, 240, 290, 4.6, 4.3, u) end},
    {id = 4, dur = 2.1, fov = 50, setup = function() place(F.X, F.Z, 0) end, ev = {{0.0, neck(15, 0, 0.6)}},
     cam = dolly(v3(13.2, 10.5, -16.5), v3(12.6, 6.0, -13.5), v3(11.2, 3.0, 0), v3(11.2, 3.0, 0))},
    {id = 20, dur = 2.7, fov = 42, setup = function() place(F.X, F.Z, 0) end, ev = {{0.25, emote("laugh")}},
     cam = dolly(v3(12.3, 3.9, -5.8), v3(12.7, 4.8, -10.0), v3(11.6, 3.4, 0), v3(11.6, 3.4, 0))},
    {id = 21, dur = 2.1, fov = 40, setup = away, cam = function(u) return orbit(v3(10, 4.0, 0), 4.6, 290, 250, 3.4, 4.8, u) end},
    {id = 22, dur = 2.5, fov = 42, setup = function() place(F.X, F.Z, 0) end, ev = {{0.35, emote("wave")}},
     cam = dolly(v3(12.5, 4.1, -8.2), v3(12.4, 4.4, -5.4), v3(11.8, 3.9, 0), v3(11.8, 3.9, 0))},
    {id = 23, dur = 2.25, fov = 46, ev = {{0.0, neck(20, 0, 0.8)}},
     cam = dolly(v3(12.1, 4.2, -8.0), v3(12.0, 9.5, -15.5), v3(11.2, 3.0, 0), v3(11.2, 2.0, 0))},
  },
}

V.h = {place = place, away = away, walk = walk, emote = emote, turn = turn, neck = neck, nod = nod, shake = shake,
  bright = bright, pop = pop, lit = lit, snowOn = snowOn, snowOff = snowOff, flicker = flicker, dolly = dolly, orbit = orbit, F = F, v3 = v3}

V.takes.T = { -- lighting test: face close-up, lantern off then on
  {id = 99, dur = 3.0, fov = 40, setup = function() place(F.X, F.Z, 0); V.light.Brightness = 0; snowOff() end, ev = {{1.5, function() lit() end}},
   cam = dolly(v3(12.0, 4.0, -5.5), v3(12.0, 4.0, -5.5), v3(11.6, 3.8, 0), v3(11.6, 3.8, 0))},
}

do -- take R (fix round re-shoot of shots 8, 10, 14); run with LOOK at amb/out 70 grey, exp 0, light 0
  local by = {}
  for _, t in pairs({V.takes.A, V.takes.B, V.takes.C}) do for _, s in ipairs(t) do by[s.id] = s end end
  V.takes.R = {by[8], by[10], by[14]}
end

function V.prewarm() place(F.X, F.Z, 0); lit(); snowOn(); V.camfn = function() return CFrame.lookAt(v3(12.5, 4, -7), v3(11.5, 3.5, 0)) end end

function V.run(take)
  assert(game.GameId == 10779994829)
  V.busy, V.log = true, {}
  task.spawn(function()
    V.camfn = nil
    local first = V.takes[take][1]
    if first.setup then first.setup() end
    cam.FieldOfView = first.fov or 40
    V.camfn = function() return first.cam(0) end
    task.wait(0.5)
    V.flash.Visible = true; task.wait(0.25); V.flash.Visible = false
    local T0 = os.clock()
    for _, s in ipairs(V.takes[take]) do
      for _, tr in pairs(V.tracks) do tr:Stop(0.1) end
      V.nk = {p0 = 0, y0 = 0, p1 = 0, y1 = 0, t0 = 0, d = 1}
      if s.setup and s ~= first then s.setup() end
      local st = os.clock()
      if s.gap then
        task.wait(s.gap)
      else
        table.insert(V.log, {s.id, st - T0})
        cam.FieldOfView = s.fov or 40
        local len = s.dur + V.PAD
        V.camfn = function() return s.cam(prog((os.clock() - st) / len)) end
        for _, e in ipairs(s.ev or {}) do task.delay(e[1], e[2]) end
        while os.clock() - st < len do RS.Heartbeat:Wait() end
      end
    end
    V.busy = false
  end)
  return "running " .. take
end

function V.report()
  local t = {}
  for _, l in ipairs(V.log or {}) do table.insert(t, ("%d=%.3f"):format(l[1], l[2])) end
  return (V.busy and "busy " or "done ") .. table.concat(t, " ")
end

return V.setup()
