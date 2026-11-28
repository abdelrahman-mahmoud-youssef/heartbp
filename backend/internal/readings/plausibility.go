package readings

// Reject tier, pending clinical review. The same values live in
// mobile/assets/clinical/default_categories.json, and a test fails if the two differ.
const (
	PressureMinMmhg = 1
	PressureMaxMmhg = 299
	PulseMinBpm     = 1
	PulseMaxBpm     = 299
)

// Plausible applies only the reject tier: a value outside the confirm tier was already confirmed by the patient.
func Plausible(systolicMmhg, diastolicMmhg int16, pulseBpm *int16) (pressureOK, orderOK, pulseOK bool) {
	pressureOK = inRange(systolicMmhg, PressureMinMmhg, PressureMaxMmhg) && inRange(diastolicMmhg, PressureMinMmhg, PressureMaxMmhg)
	orderOK = systolicMmhg > diastolicMmhg
	pulseOK = pulseBpm == nil || inRange(*pulseBpm, PulseMinBpm, PulseMaxBpm)
	return pressureOK, orderOK, pulseOK
}

func inRange(v int16, lowest, highest int16) bool {
	return v >= lowest && v <= highest
}
