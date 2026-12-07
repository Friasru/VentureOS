-- Play-time only (Server datamodel): generic avatar for promo_v5. Gone when play stops.
assert(game.GameId == 10779994829)
local Players = game:GetService("Players")
local plr = Players:GetPlayers()[1]
while not plr do task.wait(0.2); plr = Players:GetPlayers()[1] end
local desc = Instance.new("HumanoidDescription") -- all asset ids default 0: blocky R15, no catalog items
local skin, torso, legs = Color3.fromRGB(235,190,150), Color3.fromRGB(45,95,60), Color3.fromRGB(65,65,70)
desc.HeadColor, desc.LeftArmColor, desc.RightArmColor = skin, skin, skin
desc.TorsoColor, desc.LeftLegColor, desc.RightLegColor = torso, legs, legs
plr:LoadCharacterWithHumanoidDescription(desc)
local char = plr.Character
local hum = char:WaitForChild("Humanoid")
hum.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None
hum.NameDisplayDistance = 0
local head = char:WaitForChild("Head")
-- original 3-part knit beanie (brim sits above the eyes) (red body, white brim, white pompom), welded to the player's own head
local function part(name, shape, size, color, offset)
  local p = Instance.new("Part")
  p.Name, p.Shape, p.Size, p.Color = name, shape, size, color
  p.Material = Enum.Material.Fabric
  p.CanCollide, p.CanQuery, p.CanTouch, p.Massless = false, false, false, true
  p.CFrame = head.CFrame * offset
  local w = Instance.new("WeldConstraint"); w.Part0, w.Part1 = head, p; w.Parent = p
  p.Parent = char
end
part("BeanieBody", Enum.PartType.Ball, Vector3.new(1.35,1.35,1.35), Color3.fromRGB(200,30,35), CFrame.new(0,0.62,0))
part("BeanieBrim", Enum.PartType.Cylinder, Vector3.new(0.38,1.38,1.38), Color3.fromRGB(245,245,245), CFrame.new(0,0.56,0) * CFrame.Angles(0,0,math.rad(90)))
part("BeaniePom", Enum.PartType.Ball, Vector3.new(0.45,0.45,0.45), Color3.fromRGB(245,245,245), CFrame.new(0,1.32,0))
local a2 = char:WaitForChild("Animate"):WaitForChild("idle"):FindFirstChild("Animation2")
if a2 then a2:Destroy() end -- idle look-around variant swings an arm into frame edges
local d = hum:GetAppliedDescription()
return ("rig=%s head=%s arms=%s/%s torso=%s legs=%s/%s face=%d shirt=%d pants=%d hats='%s' idleKids=%d nameplate=%s"):format(
  hum.RigType.Name, tostring(d.HeadColor), tostring(d.LeftArmColor), tostring(d.RightArmColor), tostring(d.TorsoColor),
  tostring(d.LeftLegColor), tostring(d.RightLegColor), d.Face, d.Shirt, d.Pants, d.HatAccessory,
  #char.Animate.idle:GetChildren(), hum.DisplayDistanceType.Name)
