package main

import (
	"fmt"
	"strings"
	"testing"
)

func TestProtocolMismatchNamesBothVersions(t *testing.T) {
	// Any version but the helper's, so the test holds after every bump of protocolVersion.
	server := protocolVersion + 1
	err := protocolMismatch(fmt.Appendf(nil, `{"protocolVersion": %d, "appVersion": "9.9.9"}`, server))
	for _, want := range []string{
		"OmniWM 9.9.9",
		fmt.Sprintf("speaks IPC protocol %d", server),
		fmt.Sprintf("the helper protocol %d", protocolVersion),
		"ipc.go",
	} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("%q doesn't contain %q", err, want)
		}
	}
	if err := protocolMismatch(nil); !strings.Contains(err.Error(), "another protocol") {
		t.Errorf("without OmniWM's version: %q", err)
	}
}
