/* A made-up stay used by "Try a sample stay" and by the tests. Not a real client. */
export const SAMPLE = {
  client: { name: "Dana Whitfield", phone: "(720) 555-0142", email: "dana@example.com", partner: { name: "Chris Whitfield", phone: "(720) 555-0177" }, updates: "text", photos: "A couple a day is perfect" },
  stay: { services: ["overnight"], start: "2026-12-18", startTime: "16:00", end: "2026-12-21", endTime: "11:00", visits: [], notes: "We land around 10 AM on the 21st." },
  pets: [
    {
      name: "Juniper", species: "dog", breed: "Golden retriever", age: "9 years", weight: "68 lb",
      food: { brand: "Purina Pro Plan Senior", amount: "2 cups", times: ["07:00", "17:30"], where: "Bin in the pantry, scoop inside", notes: "Add a spoon of warm water" },
      treats: "Two dental chews a day, no rawhide", allergies: "Chicken",
      meds: [{ name: "Carprofen", dose: "75 mg", how: "wrapped in a pill pocket with breakfast", times: ["07:00"] }],
      walks: { times: ["08:00", "16:30"], gear: "Red harness on the hook by the garage door", notes: "Pulls toward rabbits; skip the open space trail" },
      potty: "Back yard first thing, last trip at 9:30 PM", behavior: "Sweet with people, nervous with big dogs", fears: "Fireworks and thunder: thunder shirt in the hall closet",
      escape: "Will slip out the front door if it's left open", sleep: "Her bed in the main bedroom", allowed: "Everywhere but the white couch",
      vet: { name: "Red Hawk Animal Hospital", phone: "(303) 555-0190", address: "Castle Rock" }, microchip: "Yes", notes: ""
    },
    {
      name: "Pickle", species: "cat", breed: "Tabby", age: "4 years", weight: "11 lb",
      food: { brand: "wet food", amount: "half a can", times: ["07:00", "18:00"], where: "Cabinet left of the fridge", notes: "Feed in the laundry room so Juniper doesn't steal it" },
      treats: "", allergies: "", meds: [], walks: { times: [], gear: "", notes: "" },
      potty: "Litter box in the laundry room, scoop daily", behavior: "Hides at first, comes out by night two", fears: "", escape: "", sleep: "Anywhere", allowed: "",
      vet: { name: "Red Hawk Animal Hospital", phone: "(303) 555-0190", address: "" }, microchip: "", notes: ""
    }
  ],
  home: {
    address: "1234 Sample Lane, Castle Rock, CO", access: "Keypad on the front door",
    lockboxCode: "", doorCode: "4821", garageCode: "", alarmCode: "1357", alarmNotes: "Panel inside the front door: enter the code, then press Off. Set it to Away when you leave.",
    wifiName: "Whitfield-Home", wifiPass: "sample-wifi-pass", thermostat: "Leave it at 66, set it back to 68 when you leave",
    trashDays: [6], trashNightBefore: true, trashNotes: "Recycling every other week (blue lid)",
    mail: "Grab the mail every day and packages from the porch", plantDays: [6], plants: "Fern in the kitchen window, one cup",
    lights: "Lamp in the front room on at night", offLimits: "The office", parking: "Driveway, left side", shutoffs: "Water shutoff in the basement by the furnace",
    quirks: "The back door sticks; lift the handle to lock it", leaveKey: "Nothing to leave: it's a keypad"
  },
  emergency: { contact: { name: "Maria Lopez", phone: "(303) 555-0165", relation: "neighbor two doors down" }, erVet: { name: "the nearest 24-hour emergency vet", phone: "" }, authorize: "yes", limit: "$1,500" },
  extras: "Juniper loves belly rubs. Thank you!"
};
