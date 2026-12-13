const C3 = self.C3;
self.C3_GetObjectRefTable = function () {
	return [
		C3.Plugins.TiledBg,
		C3.Behaviors.Physics,
		C3.Plugins.Sprite,
		C3.Behaviors.Tween,
		C3.Behaviors.Timer,
		C3.Plugins.Keyboard,
		C3.Plugins.Text,
		C3.Plugins.Audio,
		C3.Plugins.Mouse,
		C3.Plugins.LocalStorage
	];
};
self.C3_JsPropNameTable = [
	{Physics: 0},
	{Curb: 0},
	{Road: 0},
	{Grass: 0},
	{speed: 0},
	{moveSpeed: 0},
	{turnTorque: 0},
	{gear: 0},
	{VerticalSpeed: 0},
	{spunOut: 0},
	{Tween: 0},
	{Player: 0},
	{changingLanes: 0},
	{laneForceScale: 0},
	{angleForceScale: 0},
	{canChangeLane: 0},
	{currentLane: 0},
	{Timer: 0},
	{NPC: 0},
	{Keyboard: 0},
	{CenterLanes: 0},
	{Gear: 0},
	{gearLine: 0},
	{Score: 0},
	{Audio: 0},
	{Title: 0},
	{bestScore: 0},
	{startButton: 0},
	{Mouse: 0},
	{LocalStorage: 0},
	{Background: 0}
];

self.InstanceType = {
	Curb: class extends self.ITiledBackgroundInstance {},
	Road: class extends self.ITiledBackgroundInstance {},
	Grass: class extends self.ITiledBackgroundInstance {},
	Player: class extends self.ISpriteInstance {},
	NPC: class extends self.ISpriteInstance {},
	Keyboard: class extends self.IInstance {},
	CenterLanes: class extends self.ISpriteInstance {},
	Gear: class extends self.ISpriteInstance {},
	gearLine: class extends self.ISpriteInstance {},
	Score: class extends self.ITextInstance {},
	Audio: class extends self.IInstance {},
	Title: class extends self.ISpriteInstance {},
	bestScore: class extends self.ITextInstance {},
	startButton: class extends self.ISpriteInstance {},
	Mouse: class extends self.IInstance {},
	LocalStorage: class extends self.IInstance {},
	Background: class extends self.ITiledBackgroundInstance {}
}