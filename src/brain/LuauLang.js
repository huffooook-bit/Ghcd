// LuauLang.js
// Quy tắc ngôn ngữ Luau, bộ kiểm tra/sửa cú pháp và thư viện code mẫu cho Não chính

const LUAU_SPEC = {
  language: "Luau",
  keywords: [
    "local", "function", "end", "if", "then", "elseif", "else",
    "for", "in", "do", "while", "repeat", "until", "return", "and", "or", "not",
    "break", "continue", "nil", "true", "false"
  ],
  builtins: [
    "game", "script", "workspace", "task", "os", "math", "table", "string",
    "Color3", "Vector3", "Vector2", "CFrame", "Instance", "UDim2", "TweenInfo",
    "Enum", "Random", "tonumber", "tostring", "type", "typeof", "pcall",
    "ipairs", "pairs", "next", "select", "setmetatable", "getmetatable",
    "print", "warn", "error", "assert", "require"
  ],
  services: [
    "Players", "ReplicatedStorage", "ServerStorage", "ServerScriptService",
    "TweenService", "RunService", "UserInputService", "DataStoreService",
    "Debris", "Lighting", "SoundService", "MarketplaceService",
    "TeleportService", "CollectionService", "ContextActionService",
    "StarterGui", "PathfindingService", "HttpService", "TextService"
  ],
  operators: {
    notEqual: "~=",
    equal: "==",
    concat: "..",
    length: "#",
    compoundAdd: "+=",
    compoundSub: "-=",
    compoundMul: "*=",
    compoundDiv: "/=",
    floorDiv: "//",
    power: "^",
    modulo: "%"
  }
};

// ---------------------------------------------------------------------------
// THƯ VIỆN CODE LUAU MẪU
// Mỗi mục: { title, kind, tags, code }
// kind: Script (server) | LocalScript (client) | ModuleScript
// ---------------------------------------------------------------------------
const LUAU_SNIPPETS = {
  // ======================= GUI / CLIENT =======================
  rainbowButton: {
    title: "Nút đổi màu cầu vồng",
    kind: "LocalScript",
    tags: ["button", "nút", "rainbow", "màu", "color", "gui"],
    code: String.raw`-- Đặt LocalScript này bên trong một TextButton
local RunService = game:GetService("RunService")

local button = script.Parent
local hue = 0
local speed = 0.25

RunService.RenderStepped:Connect(function(dt)
	hue = (hue + dt * speed) % 1
	button.BackgroundColor3 = Color3.fromHSV(hue, 1, 1)
end)`
  },

  rainbowButtonClick: {
    title: "Nút cầu vồng bật/tắt khi bấm",
    kind: "LocalScript",
    tags: ["button", "nút", "rainbow", "toggle", "click"],
    code: String.raw`local RunService = game:GetService("RunService")

local button = script.Parent
local running = false
local hue = 0
local connection = nil

local function start()
	connection = RunService.RenderStepped:Connect(function(dt)
		hue = (hue + dt * 0.4) % 1
		button.BackgroundColor3 = Color3.fromHSV(hue, 0.9, 1)
	end)
end

local function stop()
	if connection then
		connection:Disconnect()
		connection = nil
	end
	button.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
end

button.MouseButton1Click:Connect(function()
	running = not running
	if running then
		button.Text = "Tắt cầu vồng"
		start()
	else
		button.Text = "Bật cầu vồng"
		stop()
	end
end)`
  },

  hoverButton: {
    title: "Hiệu ứng rê chuột vào nút",
    kind: "LocalScript",
    tags: ["button", "hover", "tween", "gui"],
    code: String.raw`local TweenService = game:GetService("TweenService")

local button = script.Parent
local info = TweenInfo.new(0.2, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)

local normalSize = button.Size
local bigSize = UDim2.new(
	normalSize.X.Scale * 1.1, normalSize.X.Offset,
	normalSize.Y.Scale * 1.1, normalSize.Y.Offset
)

button.MouseEnter:Connect(function()
	TweenService:Create(button, info, { Size = bigSize }):Play()
end)

button.MouseLeave:Connect(function()
	TweenService:Create(button, info, { Size = normalSize }):Play()
end)`
  },

  toggleGui: {
    title: "Bật/tắt khung GUI",
    kind: "LocalScript",
    tags: ["gui", "frame", "toggle", "menu"],
    code: String.raw`local button = script.Parent
local frame = button.Parent:WaitForChild("MainFrame")

frame.Visible = false

button.MouseButton1Click:Connect(function()
	frame.Visible = not frame.Visible
end)`
  },

  fadeInGui: {
    title: "Khung GUI hiện dần",
    kind: "LocalScript",
    tags: ["gui", "fade", "tween", "transparency"],
    code: String.raw`local TweenService = game:GetService("TweenService")

local frame = script.Parent
frame.BackgroundTransparency = 1

local tween = TweenService:Create(
	frame,
	TweenInfo.new(1, Enum.EasingStyle.Sine),
	{ BackgroundTransparency = 0 }
)
tween:Play()`
  },

  typewriterText: {
    title: "Chữ chạy từng ký tự",
    kind: "LocalScript",
    tags: ["text", "label", "typewriter", "gui"],
    code: String.raw`local label = script.Parent
local message = "Chào mừng bạn đến với game!"

label.Text = ""

local function typeText(text, delay)
	for i = 1, #text do
		label.Text = string.sub(text, 1, i)
		task.wait(delay)
	end
end

typeText(message, 0.05)`
  },

  countdownGui: {
    title: "Đồng hồ đếm ngược",
    kind: "LocalScript",
    tags: ["countdown", "timer", "đếm ngược", "label"],
    code: String.raw`local label = script.Parent
local seconds = 60

while seconds > 0 do
	local m = math.floor(seconds / 60)
	local s = seconds % 60
	label.Text = string.format("%02d:%02d", m, s)
	task.wait(1)
	seconds -= 1
end

label.Text = "Hết giờ!"`
  },

  // ======================= PLAYER / CHARACTER =======================
  sprint: {
    title: "Chạy nhanh khi giữ Shift",
    kind: "LocalScript",
    tags: ["sprint", "speed", "input", "shift", "chạy"],
    code: String.raw`local Players = game:GetService("Players")
local UserInputService = game:GetService("UserInputService")

local player = Players.LocalPlayer
local WALK_SPEED = 16
local RUN_SPEED = 32

local function getHumanoid()
	local character = player.Character or player.CharacterAdded:Wait()
	return character:WaitForChild("Humanoid")
end

UserInputService.InputBegan:Connect(function(input, processed)
	if processed then return end
	if input.KeyCode == Enum.KeyCode.LeftShift then
		getHumanoid().WalkSpeed = RUN_SPEED
	end
end)

UserInputService.InputEnded:Connect(function(input)
	if input.KeyCode == Enum.KeyCode.LeftShift then
		getHumanoid().WalkSpeed = WALK_SPEED
	end
end)`
  },

  doubleJump: {
    title: "Nhảy đôi",
    kind: "LocalScript",
    tags: ["jump", "double jump", "nhảy", "input"],
    code: String.raw`local Players = game:GetService("Players")
local UserInputService = game:GetService("UserInputService")

local player = Players.LocalPlayer
local character = player.Character or player.CharacterAdded:Wait()
local humanoid = character:WaitForChild("Humanoid")

local canDouble = false
local used = false

humanoid.StateChanged:Connect(function(_, new)
	if new == Enum.HumanoidStateType.Freefall then
		canDouble = true
	elseif new == Enum.HumanoidStateType.Landed then
		canDouble = false
		used = false
	end
end)

UserInputService.JumpRequest:Connect(function()
	if canDouble and not used then
		used = true
		humanoid:ChangeState(Enum.HumanoidStateType.Jumping)
	end
end)`
  },

  leaderstats: {
    title: "Bảng điểm leaderstats",
    kind: "Script",
    tags: ["leaderstats", "coins", "tiền", "điểm", "player"],
    code: String.raw`local Players = game:GetService("Players")

local function createLeaderstats(player)
	local folder = Instance.new("Folder")
	folder.Name = "leaderstats"
	folder.Parent = player

	local coins = Instance.new("IntValue")
	coins.Name = "Coins"
	coins.Value = 0
	coins.Parent = folder

	local level = Instance.new("IntValue")
	level.Name = "Level"
	level.Value = 1
	level.Parent = folder
end

Players.PlayerAdded:Connect(createLeaderstats)`
  },

  dataStore: {
    title: "Lưu và tải dữ liệu người chơi",
    kind: "Script",
    tags: ["datastore", "save", "load", "lưu", "dữ liệu"],
    code: String.raw`local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")

local store = DataStoreService:GetDataStore("PlayerData_v1")

local function loadData(player)
	local key = "user_" .. player.UserId
	local ok, data = pcall(function()
		return store:GetAsync(key)
	end)

	local folder = Instance.new("Folder")
	folder.Name = "leaderstats"
	folder.Parent = player

	local coins = Instance.new("IntValue")
	coins.Name = "Coins"
	coins.Value = (ok and data and data.Coins) or 0
	coins.Parent = folder
end

local function saveData(player)
	local stats = player:FindFirstChild("leaderstats")
	if not stats then return end

	local key = "user_" .. player.UserId
	local payload = { Coins = stats.Coins.Value }

	local ok, err = pcall(function()
		store:SetAsync(key, payload)
	end)
	if not ok then
		warn("Lưu thất bại:", err)
	end
end

Players.PlayerAdded:Connect(loadData)
Players.PlayerRemoving:Connect(saveData)

game:BindToClose(function()
	for _, player in ipairs(Players:GetPlayers()) do
		saveData(player)
	end
end)`
  },

  respawnHealth: {
    title: "Hồi máu theo thời gian",
    kind: "Script",
    tags: ["health", "heal", "máu", "humanoid"],
    code: String.raw`local Players = game:GetService("Players")

local HEAL_PER_SECOND = 2

local function onCharacter(character)
	local humanoid = character:WaitForChild("Humanoid")
	while humanoid.Parent and humanoid.Health > 0 do
		if humanoid.Health < humanoid.MaxHealth then
			humanoid.Health = math.min(humanoid.Health + HEAL_PER_SECOND, humanoid.MaxHealth)
		end
		task.wait(1)
	end
end

Players.PlayerAdded:Connect(function(player)
	player.CharacterAdded:Connect(onCharacter)
end)`
  },

  chatCommands: {
    title: "Lệnh chat đơn giản",
    kind: "Script",
    tags: ["chat", "command", "lệnh", "admin"],
    code: String.raw`local Players = game:GetService("Players")

local ADMINS = { [1] = true }

local commands = {}

commands["speed"] = function(player, args)
	local value = tonumber(args[1]) or 16
	local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
	if humanoid then
		humanoid.WalkSpeed = value
	end
end

commands["kill"] = function(player)
	local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
	if humanoid then
		humanoid.Health = 0
	end
end

Players.PlayerAdded:Connect(function(player)
	player.Chatted:Connect(function(message)
		if not ADMINS[player.UserId] then return end
		if string.sub(message, 1, 1) ~= "!" then return end

		local parts = string.split(string.sub(message, 2), " ")
		local name = table.remove(parts, 1)
		local handler = commands[name]
		if handler then
			handler(player, parts)
		end
	end)
end)`
  },

  // ======================= PARTS / WORLD =======================
  touchPart: {
    title: "Part chạm vào người chơi",
    kind: "Script",
    tags: ["touch", "part", "chạm", "touched"],
    code: String.raw`local part = script.Parent
local cooldown = false

part.Touched:Connect(function(hit)
	local humanoid = hit.Parent:FindFirstChildOfClass("Humanoid")
	if humanoid and not cooldown then
		cooldown = true
		print("Người chơi đã chạm:", hit.Parent.Name)
		task.wait(1)
		cooldown = false
	end
end)`
  },

  killBrick: {
    title: "Gạch sát thương",
    kind: "Script",
    tags: ["kill", "brick", "damage", "sát thương", "lava"],
    code: String.raw`local part = script.Parent
local DAMAGE = 25

part.Touched:Connect(function(hit)
	local humanoid = hit.Parent:FindFirstChildOfClass("Humanoid")
	if humanoid then
		humanoid:TakeDamage(DAMAGE)
	end
end)`
  },

  checkpoint: {
    title: "Điểm hồi sinh (checkpoint)",
    kind: "Script",
    tags: ["checkpoint", "spawn", "respawn", "obby"],
    code: String.raw`local Players = game:GetService("Players")

local checkpoint = script.Parent
local saved = {}

checkpoint.Touched:Connect(function(hit)
	local player = Players:GetPlayerFromCharacter(hit.Parent)
	if player then
		saved[player.UserId] = checkpoint.CFrame + Vector3.new(0, 4, 0)
	end
end)

Players.PlayerAdded:Connect(function(player)
	player.CharacterAdded:Connect(function(character)
		local target = saved[player.UserId]
		if target then
			task.wait()
			character:PivotTo(target)
		end
	end)
end)`
  },

  teleportPad: {
    title: "Bệ dịch chuyển",
    kind: "Script",
    tags: ["teleport", "dịch chuyển", "pad"],
    code: String.raw`local pad = script.Parent
local destination = workspace:WaitForChild("TeleportTarget")
local busy = false

pad.Touched:Connect(function(hit)
	local character = hit.Parent
	local root = character:FindFirstChild("HumanoidRootPart")
	if root and not busy then
		busy = true
		character:PivotTo(destination.CFrame + Vector3.new(0, 4, 0))
		task.wait(2)
		busy = false
	end
end)`
  },

  spinningPart: {
    title: "Part xoay liên tục",
    kind: "Script",
    tags: ["spin", "rotate", "xoay", "part"],
    code: String.raw`local RunService = game:GetService("RunService")

local part = script.Parent
local speed = math.rad(90)

RunService.Heartbeat:Connect(function(dt)
	part.CFrame = part.CFrame * CFrame.Angles(0, speed * dt, 0)
end)`
  },

  floatingPart: {
    title: "Part lơ lửng lên xuống",
    kind: "Script",
    tags: ["float", "bobbing", "sin", "part"],
    code: String.raw`local RunService = game:GetService("RunService")

local part = script.Parent
local origin = part.Position
local amplitude = 2
local frequency = 1.5

RunService.Heartbeat:Connect(function()
	local offset = math.sin(os.clock() * frequency) * amplitude
	part.Position = origin + Vector3.new(0, offset, 0)
end)`
  },

  rainbowPart: {
    title: "Part đổi màu cầu vồng",
    kind: "Script",
    tags: ["rainbow", "part", "màu", "color"],
    code: String.raw`local part = script.Parent
local hue = 0

while true do
	hue = (hue + 0.01) % 1
	part.Color = Color3.fromHSV(hue, 1, 1)
	task.wait(0.03)
end`
  },

  movingPlatform: {
    title: "Bệ di chuyển qua lại",
    kind: "Script",
    tags: ["platform", "tween", "moving", "obby", "bệ"],
    code: String.raw`local TweenService = game:GetService("TweenService")

local platform = script.Parent
local startPos = platform.Position
local endPos = startPos + Vector3.new(30, 0, 0)

local info = TweenInfo.new(
	4,
	Enum.EasingStyle.Sine,
	Enum.EasingDirection.InOut,
	-1,
	true
)

local tween = TweenService:Create(platform, info, { Position = endPos })
tween:Play()`
  },

  autoDoor: {
    title: "Cửa tự mở",
    kind: "Script",
    tags: ["door", "cửa", "tween", "proximity"],
    code: String.raw`local TweenService = game:GetService("TweenService")

local door = script.Parent
local detector = door.Parent:WaitForChild("Detector")

local closedCF = door.CFrame
local openCF = closedCF * CFrame.new(0, 8, 0)
local info = TweenInfo.new(0.6, Enum.EasingStyle.Quad)

local count = 0

local function setOpen(state)
	local goal = state and openCF or closedCF
	TweenService:Create(door, info, { CFrame = goal }):Play()
end

detector.Touched:Connect(function(hit)
	if hit.Parent:FindFirstChildOfClass("Humanoid") then
		count += 1
		setOpen(true)
	end
end)

detector.TouchEnded:Connect(function(hit)
	if hit.Parent:FindFirstChildOfClass("Humanoid") then
		count = math.max(count - 1, 0)
		if count == 0 then
			setOpen(false)
		end
	end
end)`
  },

  coinPickup: {
    title: "Nhặt xu",
    kind: "Script",
    tags: ["coin", "xu", "pickup", "leaderstats"],
    code: String.raw`local Players = game:GetService("Players")

local coin = script.Parent
local VALUE = 5
local collected = false

coin.Touched:Connect(function(hit)
	if collected then return end

	local player = Players:GetPlayerFromCharacter(hit.Parent)
	if not player then return end

	local stats = player:FindFirstChild("leaderstats")
	local coins = stats and stats:FindFirstChild("Coins")
	if coins then
		collected = true
		coins.Value += VALUE
		coin:Destroy()
	end
end)`
  },

  partSpawner: {
    title: "Sinh part ngẫu nhiên",
    kind: "Script",
    tags: ["spawn", "part", "random", "debris"],
    code: String.raw`local Debris = game:GetService("Debris")

local rng = Random.new()

local function spawnPart()
	local part = Instance.new("Part")
	part.Size = Vector3.new(2, 2, 2)
	part.Color = Color3.fromRGB(rng:NextInteger(0, 255), rng:NextInteger(0, 255), rng:NextInteger(0, 255))
	part.Position = Vector3.new(rng:NextInteger(-30, 30), 50, rng:NextInteger(-30, 30))
	part.Parent = workspace
	Debris:AddItem(part, 10)
end

while true do
	spawnPart()
	task.wait(0.5)
end`
  },

  raycastDown: {
    title: "Raycast xuống mặt đất",
    kind: "Script",
    tags: ["raycast", "ground", "tia"],
    code: String.raw`local function getGroundPosition(origin, ignoreList)
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	params.FilterDescendantsInstances = ignoreList or {}

	local result = workspace:Raycast(origin, Vector3.new(0, -500, 0), params)
	if result then
		return result.Position, result.Instance
	end
	return nil
end

local pos, hitPart = getGroundPosition(Vector3.new(0, 100, 0))
print(pos, hitPart)`
  },

  dayNightCycle: {
    title: "Chu kỳ ngày đêm",
    kind: "Script",
    tags: ["lighting", "day", "night", "ngày đêm"],
    code: String.raw`local Lighting = game:GetService("Lighting")

local MINUTES_PER_SECOND = 2

while true do
	Lighting:SetMinutesAfterMidnight(Lighting:GetMinutesAfterMidnight() + MINUTES_PER_SECOND)
	task.wait(0.1)
end`
  },

  // ======================= REMOTE / SERVER-CLIENT =======================
  remoteServer: {
    title: "RemoteEvent phía server",
    kind: "Script",
    tags: ["remote", "event", "server", "network"],
    code: String.raw`local ReplicatedStorage = game:GetService("ReplicatedStorage")

local remote = ReplicatedStorage:WaitForChild("GiveCoins")
local lastUse = {}

remote.OnServerEvent:Connect(function(player, amount)
	if typeof(amount) ~= "number" then return end
	amount = math.clamp(math.floor(amount), 0, 10)

	local now = os.clock()
	if lastUse[player] and now - lastUse[player] < 1 then return end
	lastUse[player] = now

	local coins = player.leaderstats.Coins
	coins.Value += amount
end)`
  },

  remoteClient: {
    title: "Gọi RemoteEvent từ client",
    kind: "LocalScript",
    tags: ["remote", "event", "client", "fireserver"],
    code: String.raw`local ReplicatedStorage = game:GetService("ReplicatedStorage")

local remote = ReplicatedStorage:WaitForChild("GiveCoins")
local button = script.Parent

button.MouseButton1Click:Connect(function()
	remote:FireServer(5)
end)`
  },

  remoteFunction: {
    title: "RemoteFunction trả về dữ liệu",
    kind: "Script",
    tags: ["remotefunction", "invoke", "server"],
    code: String.raw`local ReplicatedStorage = game:GetService("ReplicatedStorage")

local getCoins = ReplicatedStorage:WaitForChild("GetCoins")

getCoins.OnServerInvoke = function(player)
	local stats = player:FindFirstChild("leaderstats")
	local coins = stats and stats:FindFirstChild("Coins")
	return coins and coins.Value or 0
end`
  },

  // ======================= MODULES / OOP / UTILS =======================
  classTemplate: {
    title: "Lớp (class) kiểu OOP",
    kind: "ModuleScript",
    tags: ["class", "oop", "metatable", "module"],
    code: String.raw`local Pet = {}
Pet.__index = Pet

function Pet.new(name, health)
	local self = setmetatable({}, Pet)
	self.Name = name
	self.Health = health or 100
	return self
end

function Pet:TakeDamage(amount)
	self.Health = math.max(self.Health - amount, 0)
	return self.Health
end

function Pet:IsAlive()
	return self.Health > 0
end

return Pet`
  },

  signalModule: {
    title: "Module Signal tự viết",
    kind: "ModuleScript",
    tags: ["signal", "event", "module", "connect"],
    code: String.raw`local Signal = {}
Signal.__index = Signal

function Signal.new()
	return setmetatable({ _handlers = {} }, Signal)
end

function Signal:Connect(callback)
	table.insert(self._handlers, callback)
	return {
		Disconnect = function()
			local index = table.find(self._handlers, callback)
			if index then
				table.remove(self._handlers, index)
			end
		end,
	}
end

function Signal:Fire(...)
	for _, handler in ipairs(self._handlers) do
		task.spawn(handler, ...)
	end
end

return Signal`
  },

  tableUtils: {
    title: "Tiện ích bảng (table)",
    kind: "ModuleScript",
    tags: ["table", "bảng", "utils", "map", "filter"],
    code: String.raw`local TableUtils = {}

function TableUtils.map(list, mapper)
	local out = {}
	for i, v in ipairs(list) do
		out[i] = mapper(v, i)
	end
	return out
end

function TableUtils.filter(list, predicate)
	local out = {}
	for _, v in ipairs(list) do
		if predicate(v) then
			table.insert(out, v)
		end
	end
	return out
end

function TableUtils.reduce(list, reducer, initial)
	local acc = initial
	for _, v in ipairs(list) do
		acc = reducer(acc, v)
	end
	return acc
end

function TableUtils.deepCopy(original)
	local copy = {}
	for k, v in pairs(original) do
		copy[k] = type(v) == "table" and TableUtils.deepCopy(v) or v
	end
	return copy
end

function TableUtils.shuffle(list)
	local rng = Random.new()
	for i = #list, 2, -1 do
		local j = rng:NextInteger(1, i)
		list[i], list[j] = list[j], list[i]
	end
	return list
end

return TableUtils`
  },

  stringUtils: {
    title: "Tiện ích chuỗi (string)",
    kind: "ModuleScript",
    tags: ["string", "chuỗi", "utils", "format"],
    code: String.raw`local StringUtils = {}

function StringUtils.trim(text)
	return (string.gsub(text, "^%s*(.-)%s*$", "%1"))
end

function StringUtils.formatNumber(n)
	local formatted = tostring(math.floor(n))
	local k
	repeat
		formatted, k = string.gsub(formatted, "^(-?%d+)(%d%d%d)", "%1,%2")
	until k == 0
	return formatted
end

function StringUtils.formatTime(seconds)
	local m = math.floor(seconds / 60)
	local s = math.floor(seconds % 60)
	return string.format("%02d:%02d", m, s)
end

function StringUtils.capitalize(text)
	return string.upper(string.sub(text, 1, 1)) .. string.sub(text, 2)
end

return StringUtils`
  },

  mathUtils: {
    title: "Tiện ích toán học",
    kind: "ModuleScript",
    tags: ["math", "toán", "lerp", "clamp", "utils"],
    code: String.raw`local MathUtils = {}

function MathUtils.lerp(a, b, t)
	return a + (b - a) * t
end

function MathUtils.map(value, inMin, inMax, outMin, outMax)
	return outMin + (value - inMin) * (outMax - outMin) / (inMax - inMin)
end

function MathUtils.round(n, decimals)
	local mult = 10 ^ (decimals or 0)
	return math.floor(n * mult + 0.5) / mult
end

function MathUtils.isPrime(n)
	if n < 2 then return false end
	for i = 2, math.floor(math.sqrt(n)) do
		if n % i == 0 then
			return false
		end
	end
	return true
end

function MathUtils.fibonacci(n)
	local a, b = 0, 1
	for _ = 1, n do
		a, b = b, a + b
	end
	return a
end

return MathUtils`
  },

  cooldownModule: {
    title: "Bộ đếm hồi chiêu (cooldown)",
    kind: "ModuleScript",
    tags: ["cooldown", "hồi chiêu", "debounce", "module"],
    code: String.raw`local Cooldown = {}
Cooldown.__index = Cooldown

function Cooldown.new(duration)
	return setmetatable({ _duration = duration, _last = {} }, Cooldown)
end

function Cooldown:Ready(key)
	local last = self._last[key]
	return last == nil or os.clock() - last >= self._duration
end

function Cooldown:Use(key)
	if self:Ready(key) then
		self._last[key] = os.clock()
		return true
	end
	return false
end

return Cooldown`
  },

  stateMachine: {
    title: "Máy trạng thái (state machine)",
    kind: "ModuleScript",
    tags: ["state", "machine", "trạng thái", "ai"],
    code: String.raw`local StateMachine = {}
StateMachine.__index = StateMachine

function StateMachine.new(states, initial)
	local self = setmetatable({}, StateMachine)
	self.States = states
	self.Current = initial
	return self
end

function StateMachine:Change(name)
	local old = self.States[self.Current]
	if old and old.Exit then
		old.Exit()
	end

	self.Current = name

	local new = self.States[name]
	if new and new.Enter then
		new.Enter()
	end
end

function StateMachine:Update(dt)
	local state = self.States[self.Current]
	if state and state.Update then
		state.Update(dt)
	end
end

return StateMachine`
  },

  // ======================= AUDIO / FX / AI =======================
  playSound: {
    title: "Phát âm thanh khi bấm",
    kind: "LocalScript",
    tags: ["sound", "âm thanh", "audio", "click"],
    code: String.raw`local button = script.Parent
local sound = Instance.new("Sound")
sound.SoundId = "rbxassetid://0"
sound.Volume = 0.6
sound.Parent = button

button.MouseButton1Click:Connect(function()
	sound:Play()
end)`
  },

  cameraShake: {
    title: "Rung camera",
    kind: "LocalScript",
    tags: ["camera", "shake", "rung", "effect"],
    code: String.raw`local RunService = game:GetService("RunService")
local Players = game:GetService("Players")

local camera = workspace.CurrentCamera
local humanoid = Players.LocalPlayer.Character:WaitForChild("Humanoid")

local function shake(duration, strength)
	local start = os.clock()
	local connection
	connection = RunService.RenderStepped:Connect(function()
		local elapsed = os.clock() - start
		if elapsed >= duration then
			humanoid.CameraOffset = Vector3.zero
			connection:Disconnect()
			return
		end
		local fade = 1 - elapsed / duration
		humanoid.CameraOffset = Vector3.new(
			(math.random() - 0.5) * strength * fade,
			(math.random() - 0.5) * strength * fade,
			0
		)
	end)
end

shake(0.5, 1.5)`
  },

  npcPatrol: {
    title: "NPC đi tuần tra",
    kind: "Script",
    tags: ["npc", "patrol", "ai", "humanoid", "moveto"],
    code: String.raw`local npc = script.Parent
local humanoid = npc:WaitForChild("Humanoid")

local waypoints = {
	Vector3.new(0, 3, 0),
	Vector3.new(20, 3, 0),
	Vector3.new(20, 3, 20),
	Vector3.new(0, 3, 20),
}

local index = 1

while humanoid.Health > 0 do
	humanoid:MoveTo(waypoints[index])
	humanoid.MoveToFinished:Wait()
	index = index % #waypoints + 1
	task.wait(1)
end`
  },

  npcChase: {
    title: "NPC đuổi theo người chơi gần nhất",
    kind: "Script",
    tags: ["npc", "chase", "ai", "đuổi"],
    code: String.raw`local Players = game:GetService("Players")

local npc = script.Parent
local humanoid = npc:WaitForChild("Humanoid")
local root = npc:WaitForChild("HumanoidRootPart")
local RANGE = 60

local function getNearest()
	local nearest, best = nil, RANGE
	for _, player in ipairs(Players:GetPlayers()) do
		local character = player.Character
		local hrp = character and character:FindFirstChild("HumanoidRootPart")
		if hrp then
			local dist = (hrp.Position - root.Position).Magnitude
			if dist < best then
				best = dist
				nearest = hrp
			end
		end
	end
	return nearest
end

while humanoid.Health > 0 do
	local target = getNearest()
	if target then
		humanoid:MoveTo(target.Position)
	end
	task.wait(0.25)
end`
  },

  // ======================= CƠ BẢN =======================
  basicsLoops: {
    title: "Các kiểu vòng lặp cơ bản",
    kind: "Script",
    tags: ["loop", "lặp", "for", "while", "repeat", "cơ bản"],
    code: String.raw`-- Lặp theo số
for i = 1, 5 do
	print("Lần", i)
end

-- Lặp ngược
for i = 5, 1, -1 do
	print("Đếm ngược", i)
end

-- Lặp qua mảng
local fruits = { "táo", "cam", "xoài" }
for index, name in ipairs(fruits) do
	print(index, name)
end

-- Lặp qua từ điển
local scores = { An = 10, Binh = 20 }
for name, score in pairs(scores) do
	print(name, score)
end

-- Lặp có điều kiện
local n = 0
while n < 3 do
	n += 1
end

-- Lặp ít nhất một lần
repeat
	n -= 1
until n <= 0`
  },

  basicsTables: {
    title: "Mảng và từ điển cơ bản",
    kind: "Script",
    tags: ["table", "bảng", "mảng", "array", "dictionary", "cơ bản"],
    code: String.raw`local list = { 10, 20, 30 }
table.insert(list, 40)
table.insert(list, 1, 5)
table.remove(list, 2)
print(#list, table.concat(list, ", "))

table.sort(list, function(a, b)
	return a > b
end)

local info = { name = "An", age = 12 }
info.level = 3
info["age"] = 13
info.name = nil

print(table.find(list, 30))`
  },

  basicsFunctions: {
    title: "Hàm, biến và kiểu dữ liệu",
    kind: "Script",
    tags: ["function", "hàm", "biến", "type", "cơ bản"],
    code: String.raw`local function add(a: number, b: number): number
	return a + b
end

local function greet(name: string?)
	return "Xin chào " .. (name or "bạn")
end

local function sum(...)
	local total = 0
	for _, v in ipairs({ ... }) do
		total += v
	end
	return total
end

print(add(2, 3), greet(), sum(1, 2, 3, 4))

type Player = {
	Name: string,
	Score: number,
}

local p: Player = { Name = "An", Score = 0 }
p.Score += 10`
  }
};

// ---------------------------------------------------------------------------
// HÀM TRA CỨU SNIPPET
// ---------------------------------------------------------------------------
function normalizeText(text = "") {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function listLuauSnippets() {
  return Object.entries(LUAU_SNIPPETS).map(([id, s]) => ({
    id,
    title: s.title,
    kind: s.kind,
    tags: s.tags
  }));
}

function getLuauSnippet(id) {
  return LUAU_SNIPPETS[id] || null;
}

function searchLuauSnippets(query = "", limit = 5) {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const scored = [];
  for (const [id, s] of Object.entries(LUAU_SNIPPETS)) {
    const haystack = normalizeText([id, s.title, s.kind, ...s.tags].join(" "));
    let score = 0;
    for (const w of words) {
      if (haystack.includes(w)) score += 1;
      if (s.tags.some((t) => normalizeText(t) === w)) score += 2;
    }
    if (score > 0) scored.push({ id, score, snippet: s });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => ({ id: x.id, ...x.snippet }));
}

// ---------------------------------------------------------------------------
// NHẬN DIỆN YÊU CẦU CODE
// ---------------------------------------------------------------------------
function isCodeRequest(rawInput = "", tokens = []) {
  const lower = String(rawInput || "").toLowerCase();
  const hasCodeSignal =
    /\b(code|script|luau|hàm|function|biến|mảng|bảng|table|lặp|loop|màu|color|rainbow|button|nút|module|remote|datastore|npc|gui|tween)\b/i.test(
      lower
    );
  const hasActionSignal =
    /\b(viết|tạo|làm|sinh|xuất|dựng|sửa|fix|đổi|chạy|cho|thêm)\b/i.test(lower);
  const hasTokenSignal = (tokens || []).some((t) =>
    ["code", "script", "luau", "function", "button", "rainbow"].includes(
      String(t.word || "").toLowerCase()
    )
  );

  return (
    (hasCodeSignal && hasActionSignal) ||
    /\b(code button|button rainbow|code luau|viết code|tạo code)\b/i.test(lower) ||
    hasTokenSignal
  );
}

function toLuauIdentifier(rawName = "result", fallback = "result") {
  const cleaned = String(rawName || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+(.)/g, (_, ch) => ch.toUpperCase())
    .replace(/[^a-zA-Z0-9_]/g, "")
    .replace(/^[0-9_]+/, "");

  if (!cleaned || LUAU_SPEC.keywords.includes(cleaned)) {
    return fallback;
  }
  return cleaned;
}

// ---------------------------------------------------------------------------
// KIỂM TRA / SỬA CÚ PHÁP
// ---------------------------------------------------------------------------
// Đã sửa: dùng \bfunction\b để đếm cả hàm ẩn danh như Connect(function() ... end)
const BLOCK_OPENER_REGEX =
  /\bfunction\b|\b(?:if\b[\s\S]*?\bthen|for\b[\s\S]*?\bdo|while\b[\s\S]*?\bdo|repeat)\b/g;

function stripCommentsAndStrings(source) {
  return String(source || "")
    .replace(/--\[\[[\s\S]*?\]\]/g, "")
    .replace(/--[^\n]*/g, "")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''");
}

function verifyLuauSyntax(code = "") {
  const source = String(code || "");
  const errors = [];

  if (!source.trim()) {
    errors.push("Code rỗng");
    return { valid: false, errors, lineCount: 0 };
  }

  const clean = stripCommentsAndStrings(source);

  const blockOpeners = (clean.match(BLOCK_OPENER_REGEX) || []).length;
  const endCount = (clean.match(/\bend\b/g) || []).length;
  const untilCount = (clean.match(/\buntil\b/g) || []).length;
  const totalClosers = endCount + untilCount;

  if (blockOpeners > totalClosers) {
    errors.push(`Thiếu 'end' (${blockOpeners - totalClosers})`);
  } else if (totalClosers > blockOpeners) {
    errors.push(`Thừa 'end' (${totalClosers - blockOpeners})`);
  }

  const pairs = [
    ["(", ")", "ngoặc tròn ()"],
    ["[", "]", "ngoặc vuông []"],
    ["{", "}", "ngoặc nhọn {}"]
  ];

  for (const [openCh, closeCh, label] of pairs) {
    const o = (clean.match(new RegExp(`\\${openCh}`, "g")) || []).length;
    const c = (clean.match(new RegExp(`\\${closeCh}`, "g")) || []).length;
    if (o !== c) {
      errors.push(`Lệch ${label} (${o} vs ${c})`);
    }
  }

  if (/!=/.test(clean)) {
    errors.push("Dùng '!=' thay vì '~=' của Luau");
  }

  return {
    valid: errors.length === 0,
    errors,
    lineCount: source.split("\n").length
  };
}

function repairLuauSyntax(code = "") {
  let fixed = String(code || "");

  fixed = fixed.replace(/!=/g, "~=");

  const clean = stripCommentsAndStrings(fixed);

  const bracketPairs = [
    ["(", ")"],
    ["[", "]"],
    ["{", "}"]
  ];
  for (const [openCh, closeCh] of bracketPairs) {
    const o = (clean.match(new RegExp(`\\${openCh}`, "g")) || []).length;
    const c = (clean.match(new RegExp(`\\${closeCh}`, "g")) || []).length;
    if (o > c) {
      fixed += closeCh.repeat(o - c);
    }
  }

  const finalClean = stripCommentsAndStrings(fixed);
  const openers = (finalClean.match(BLOCK_OPENER_REGEX) || []).length;
  const closers =
    (finalClean.match(/\bend\b/g) || []).length +
    (finalClean.match(/\buntil\b/g) || []).length;

  if (openers > closers) {
    fixed += "\n" + Array(openers - closers).fill("end").join("\n");
  }

  return fixed.trim();
}

module.exports = {
  LUAU_SPEC,
  LUAU_SNIPPETS,
  isCodeRequest,
  toLuauIdentifier,
  verifyLuauSyntax,
  repairLuauSyntax,
  listLuauSnippets,
  getLuauSnippet,
  searchLuauSnippets
};
