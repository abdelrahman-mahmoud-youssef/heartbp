package sync

const (
	statusPending = "pending"
	statusTaken   = "taken"
	statusSkipped = "skipped"
	statusMissed  = "missed"
)

var doseStatuses = map[string]bool{statusPending: true, statusTaken: true, statusSkipped: true, statusMissed: true}

func applies(storedVersion, baseVersion int64) bool {
	return storedVersion == baseVersion
}

// A patient's record that a dose was taken or skipped is a fact that outranks any inferred state.
func doseFactWins(storedStatus, incomingStatus string) bool {
	incomingFact := incomingStatus == statusTaken || incomingStatus == statusSkipped
	storedInferred := storedStatus == statusPending || storedStatus == statusMissed
	return incomingFact && storedInferred
}

func doseApplies(storedVersion, baseVersion int64, storedStatus, incomingStatus string) bool {
	return applies(storedVersion, baseVersion) || doseFactWins(storedStatus, incomingStatus)
}
