package main

import (
	"bufio"
	"cmp"
	"encoding/json"
	"fmt"
	"maps"
	"net"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
)

// The version of OmniWM's IPC protocol the requests below follow: one JSON request per
// connection, answered by one JSON line. https://omniwm.app/reference/cli/protocol/ and
// the queries and actions pages next to it document the latest release; the reference for
// the installed one is website/src/content/docs/reference/cli/ at its tag in
// github.com/OmniNull/OmniWM. OmniWM refuses requests of any other version with
// protocol_mismatch, and npm run check compares this one with the running OmniWM's.
const protocolVersion = 25

// requestTimeout bounds a request, so a hung OmniWM fails the action instead of blocking it
// and every press waiting behind it; requests normally take a few milliseconds.
const requestTimeout = 2 * time.Second

type client struct {
	socket string
	token  string
	sent   int
}

func newClient(socket string) (*client, error) {
	secret, err := os.ReadFile(socket + ".secret")
	if err != nil {
		return nil, fmt.Errorf("cannot read OmniWM's IPC secret (is IPC on in OmniWM's settings?): %w", err)
	}
	return &client{socket: socket, token: strings.TrimSpace(string(secret))}, nil
}

type response struct {
	OK     bool   `json:"ok"`
	Code   string `json:"code"`
	Result struct {
		Payload json.RawMessage `json:"payload"`
	} `json:"result"`
}

// request sends one request and returns the payload of its result. A request that changes
// nothing (no_change, e.g. moving a window to its own workspace) succeeds, as do the error
// codes in okCodes.
func (c *client) request(kind, name string, fields map[string]any, okCodes ...string) (json.RawMessage, error) {
	payload := map[string]any{"name": name}
	maps.Copy(payload, fields)
	c.sent++
	body, err := json.Marshal(map[string]any{
		"authorizationToken": c.token,
		"id":                 strconv.Itoa(c.sent),
		"kind":               kind,
		"payload":            payload,
		"version":            protocolVersion,
	})
	if err != nil {
		return nil, err
	}

	conn, err := net.DialTimeout("unix", c.socket, requestTimeout)
	if err != nil {
		return nil, fmt.Errorf("cannot reach OmniWM (is it running with IPC on?): %w", err)
	}
	defer conn.Close()
	if err := conn.SetDeadline(time.Now().Add(requestTimeout)); err != nil {
		return nil, err
	}
	if _, err := conn.Write(append(body, '\n')); err != nil {
		return nil, fmt.Errorf("%s %s: %w", kind, name, err)
	}
	line, err := bufio.NewReader(conn).ReadBytes('\n')
	if err != nil {
		return nil, fmt.Errorf("%s %s: no response: %w", kind, name, err)
	}

	var resp response
	if err := json.Unmarshal(line, &resp); err != nil {
		return nil, fmt.Errorf("%s %s: unreadable response: %w", kind, name, err)
	}
	if resp.Code == "protocol_mismatch" {
		return nil, fmt.Errorf("%s %s: %w", kind, name, protocolMismatch(resp.Result.Payload))
	}
	if !resp.OK && resp.Code != "no_change" && !slices.Contains(okCodes, resp.Code) {
		return nil, fmt.Errorf("%s %s: %s", kind, name, cmp.Or(resp.Code, "failed"))
	}
	return resp.Result.Payload, nil
}

// protocolMismatch explains a protocol_mismatch answer, which carries OmniWM's version.
func protocolMismatch(payload json.RawMessage) error {
	var version struct {
		ProtocolVersion int    `json:"protocolVersion"`
		AppVersion      string `json:"appVersion"`
	}
	server := "another protocol"
	if err := json.Unmarshal(payload, &version); err == nil && version.ProtocolVersion != 0 {
		server = fmt.Sprintf("protocol %d", version.ProtocolVersion)
	}
	return fmt.Errorf("protocol_mismatch: OmniWM %s speaks IPC %s, the helper protocol %d; "+
		"update the helper's requests and protocolVersion in ipc.go to OmniWM's protocol reference, "+
		"then run npm run helper in ~/.config/karabiner-config",
		cmp.Or(version.AppVersion, "(unknown version)"), server, protocolVersion)
}
