package auth

import (
	"errors"

	"github.com/nyaruka/phonenumbers/v2"
)

var errPhoneInvalid = errors.New("phone number invalid")

// region is an ISO 3166 country code used only when the number has no leading +.
func normalizePhone(input, region string) (string, error) {
	num, err := phonenumbers.Parse(input, region)
	if err != nil || !phonenumbers.IsValidNumber(num) {
		return "", errPhoneInvalid
	}
	return phonenumbers.Format(num, phonenumbers.E164), nil
}
