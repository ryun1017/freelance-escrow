
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {FreelanceEscrow} from "../../contracts/FreelanceEscrow.sol";
import {EscrowHandler} from "./EscrowHandler.sol";

contract FreelanceEscrowInvariantTest is Test {
    FreelanceEscrow internal escrow;
    EscrowHandler internal handler;

    function setUp() public {
        escrow = new FreelanceEscrow();
        handler = new EscrowHandler(escrow);

        targetContract(address(handler));

        bytes4[] memory selectors = new bytes4[](6);
        selectors[0] = EscrowHandler.createAgreement.selector;
        selectors[1] = EscrowHandler.submitEvidence.selector;
        selectors[2] = EscrowHandler.approve.selector;
        selectors[3] = EscrowHandler.raiseDispute.selector;
        selectors[4] = EscrowHandler.resolveDispute.selector;
        selectors[5] = EscrowHandler.cancelAgreement.selector;

        targetSelector(
            FuzzSelector({
                addr: address(handler),
                selectors: selectors
            })
        );
    }

    // I-01: Conservation of accounted ETH
    function invariant_Conservation() public view {
        uint256 deposited;
        uint256 released;
        uint256 refunded;
        uint256 locked;

        uint256 count = escrow.agreementCount();

        for (uint256 id = 1; id <= count; ++id) {
            (
                FreelanceEscrow.Agreement memory a,
            ) = escrow.getAgreement(id);

            deposited += a.totalDeposited;
            released += a.totalReleased;
            refunded += a.totalRefunded;

            assertLe(
                a.totalReleased + a.totalRefunded,
                a.totalDeposited
            );

            locked += a.totalDeposited
                - a.totalReleased
                - a.totalRefunded;
        }

        assertEq(
            released + refunded + locked,
            deposited
        );

        // Valid escrow-only flows: no forced ETH.
        assertEq(address(escrow).balance, locked);
    }

    // I-02: No Agreement may settle more than deposited
    function invariant_NoOverRelease() public view {
        uint256 count = escrow.agreementCount();

        for (uint256 id = 1; id <= count; ++id) {
            (
                FreelanceEscrow.Agreement memory a,
            ) = escrow.getAgreement(id);

            assertLe(
                a.totalReleased + a.totalRefunded,
                a.totalDeposited
            );
        }
    }

    // I-03: Terminal states never move backwards
    function invariant_TerminalState() public view {
        assertFalse(handler.terminalViolation());
    }

    // I-04: Released/refunded totals never decrease
    function invariant_MonotonicTotals() public view {
        assertFalse(handler.monotonicViolation());
    }

    // I-05: Each milestone settles at most once
    function invariant_NoDoubleSettlement() public view {
        uint256 count = escrow.agreementCount();

        for (uint256 id = 1; id <= count; ++id) {
            (
                ,
                FreelanceEscrow.Milestone[] memory milestones
            ) = escrow.getAgreement(id);

            for (uint256 mid = 0; mid < milestones.length; ++mid) {
                uint256 settlements =
                    handler.settlementCount(id, mid);

                uint256 paid =
                    handler.settledValue(id, mid);

                assertLe(settlements, 1);

                bool terminal =
                    milestones[mid].state ==
                        FreelanceEscrow.MilestoneState.PAID ||
                    milestones[mid].state ==
                        FreelanceEscrow.MilestoneState.REFUNDED;

                if (terminal) {
                    assertEq(settlements, 1);
                    assertEq(paid, milestones[mid].amount);
                } else {
                    assertEq(settlements, 0);
                    assertEq(paid, 0);
                }
            }
        }
    }

    // Deterministic check: exercise handler lifecycle.
    function testHandlerLifecycle() public {
        handler.createAgreement(1, 2);

        handler.submitEvidence(0, 0);
        handler.approve(0, 0);

        handler.submitEvidence(0, 1);
        handler.raiseDispute(0, 1);
        handler.resolveDispute(0, 1, false);

        (
            FreelanceEscrow.Agreement memory a,
        ) = escrow.getAgreement(1);

        assertTrue(
            a.state == FreelanceEscrow.ContractState.COMPLETED
        );
        assertEq(a.totalReleased, 2);
        assertEq(a.totalRefunded, 3);
        assertEq(a.activeDisputeCount, 0);
        assertEq(address(escrow).balance, 0);

        handler.createAgreement(4, 5);
        handler.cancelAgreement(1);

        (
            FreelanceEscrow.Agreement memory b,
        ) = escrow.getAgreement(2);

        assertTrue(
            b.state == FreelanceEscrow.ContractState.CANCELLED
        );
        assertEq(b.totalRefunded, b.totalDeposited);
    }

    // Forced-ETH exception: actual balance may exceed locked.
    function testForcedETHException() public {
        handler.createAgreement(1, 2);

        (
            FreelanceEscrow.Agreement memory a,
        ) = escrow.getAgreement(1);

        uint256 locked =
            a.totalDeposited
            - a.totalReleased
            - a.totalRefunded;

        // Simulate extra ETH appearing at the contract address.
        vm.deal(address(escrow), locked + 1 ether);

        assertGt(address(escrow).balance, locked);
        assertGe(address(escrow).balance, locked);
    }
}
