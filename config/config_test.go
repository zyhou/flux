package config

import "testing"

func TestNotifySchedule(t *testing.T) {
	c, err := Load()
	if err != nil || c.NotifyAt.Hour() != 9 || c.NotifyLocation.String() != "Europe/Paris" || c.AppURL != "http://localhost:8080" {
		t.Fatalf("defaults = %+v, %v", c, err)
	}
	for name, value := range map[string]string{"NOTIFY_AT": "25:00", "NOTIFY_TZ": "Mars/Olympus"} {
		t.Run(name, func(t *testing.T) {
			t.Setenv(name, value)
			if _, err := Load(); err == nil {
				t.Errorf("%s=%s accepted", name, value)
			}
		})
	}
}
