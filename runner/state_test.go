package runner

import "testing"

func TestHasRuntime(t *testing.T) {
	tests := []struct {
		name     string
		runtimes string
		wanted   string
		want     bool
	}{
		{name: "available runtime", runtimes: "runc runsc ", wanted: "runsc", want: true},
		{name: "runtime substring", runtimes: "runc runsc-debug ", wanted: "runsc", want: false},
		{name: "missing runtime", runtimes: "runc ", wanted: "runsc", want: false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := hasRuntime(test.runtimes, test.wanted); got != test.want {
				t.Fatalf("hasRuntime(%q, %q) = %t, want %t", test.runtimes, test.wanted, got, test.want)
			}
		})
	}
}

func TestWorkloadNetworkAddressValidation(t *testing.T) {
	for _, address := range []string{"10.254.1.2", "10.254.254.2"} {
		if !validWorkloadAddress(address) {
			t.Errorf("validWorkloadAddress(%q) = false", address)
		}
	}
	for _, address := range []string{"10.254.0.2", "10.254.255.2", "10.254.1.1", "172.30.0.2", "127.0.0.1", "10.254.1.2/24"} {
		if validWorkloadAddress(address) {
			t.Errorf("validWorkloadAddress(%q) = true", address)
		}
	}
}

func TestReleaseNetworkSubnetValidation(t *testing.T) {
	for _, subnet := range []string{"10.254.1.0/24", "10.254.254.0/24"} {
		if !releaseSubnet(subnet) {
			t.Errorf("releaseSubnet(%q) = false", subnet)
		}
	}
	for _, subnet := range []string{"10.254.0.0/24", "10.254.255.0/24", "10.254.1.1/24", "172.30.0.0/24", "10.254.1.0/16"} {
		if releaseSubnet(subnet) {
			t.Errorf("releaseSubnet(%q) = true", subnet)
		}
	}
}
