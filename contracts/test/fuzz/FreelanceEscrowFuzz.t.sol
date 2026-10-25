
 // SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {FreelanceEscrow} from "../../contracts/FreelanceEscrow.sol";

contract FreelanceEscrowFuzzTest is Test {
    FreelanceEscrow internal escrow;

    address internal constant FREELANCER = address(0xBEEF);
    address internal constant ARBITER = address(0xCAFE);

    // Allow this test contract to receive refunds.
    receive() external payable {}

    function setUp() public {
        escrow = new FreelanceEscrow();
    }

    // Bound each milestone amount to [1 wei, 1000 ETH].
    function _amount(uint96 seed)
        internal
        pure
        returns (uint256)
    {
        return (uint256(seed) % (1000 ether)) + 1;
    }

    // Create a funded Agreement with two milestones.
    function _createAgreement(
        uint256 amount1,
        uint256 amount2
    ) internal returns (uint256 total) {
        total = amount1 + amount2;

        vm.deal(address(this), total);

        string[] memory titles = new string[](2);
        titles[0] = "Design";
        titles[1] = "Implementation";

        uint256[] memory amounts = new uint256[](2);
        amounts[0] = amount1;
        amounts[1] = amount2;

        uint256 id = escrow.createAgreement{value: total}(
            "Fuzz Test Project",
            payable(FREELANCER),
            ARBITER,
            titles,
            amounts
        );

        assertEq(id, 1);
    }

    // Fuzz 1: Deposit must equal total milestone amounts.
    function testFuzzDepositMatchesSum(
        uint96 seed1,
        uint96 seed2
    ) public {
        uint256 a = _amount(seed1);
        uint256 b = _amount(seed2);

        uint256 total = _createAgreement(a, b);

        (
            FreelanceEscrow.Agreement memory agreement,
            FreelanceEscrow.Milestone[] memory milestones
        ) = escrow.getAgreement(1);

        assertEq(agreement.totalDeposited, total);
        assertEq(agreement.totalReleased, 0);
        assertEq(agreement.totalRefunded, 0);

        assertEq(milestones.length, 2);
        assertEq(
            milestones[0].amount + milestones[1].amount,
            total
        );

        assertEq(address(escrow).balance, total);
    }

    // Fuzz 2: Approval transfers exactly one milestone amount.
    function testFuzzReleaseExactAmount(
        uint96 seed1,
        uint96 seed2
    ) public {
        uint256 a = _amount(seed1);
        uint256 b = _amount(seed2);

        _createAgreement(a, b);

        vm.prank(FREELANCER);
        escrow.submitMilestoneEvidence(
            1, 0, "test-cid"
        );

        uint256 beforeBalance = FREELANCER.balance;

        escrow.approveMilestone(1, 0);

        (
            FreelanceEscrow.Agreement memory agreement,
            FreelanceEscrow.Milestone[] memory milestones
        ) = escrow.getAgreement(1);

        assertEq(
            FREELANCER.balance - beforeBalance,
            a
        );

        assertEq(agreement.totalReleased, a);
        assertEq(agreement.totalRefunded, 0);

        assertEq(address(escrow).balance, b);

        assertTrue(
            milestones[0].state ==
                FreelanceEscrow.MilestoneState.PAID
        );

        assertTrue(
            milestones[1].state ==
                FreelanceEscrow.MilestoneState.PENDING
        );
    }

    // Fuzz 3: Cancellation refunds the complete deposit.
    function testFuzzCancelRefund(
        uint96 seed1,
        uint96 seed2
    ) public {
        uint256 a = _amount(seed1);
        uint256 b = _amount(seed2);

        uint256 total = _createAgreement(a, b);

        escrow.cancelAndRefund(1);

        (
            FreelanceEscrow.Agreement memory agreement,
        ) = escrow.getAgreement(1);

        assertEq(agreement.totalDeposited, total);
        assertEq(agreement.totalRefunded, total);
        assertEq(agreement.totalReleased, 0);

        assertEq(address(escrow).balance, 0);
        assertEq(address(this).balance, total);

        assertTrue(
            agreement.state ==
                FreelanceEscrow.ContractState.CANCELLED
        );
    }

    // Fuzz 4: Dispute settlement preserves ETH accounting.
    function testFuzzDisputeAccounting(
        uint96 seed1,
        uint96 seed2,
        bool releaseToFreelancer
    ) public {
        uint256 a = _amount(seed1);
        uint256 b = _amount(seed2);

        uint256 total = _createAgreement(a, b);

        vm.prank(FREELANCER);
        escrow.submitMilestoneEvidence(
            1, 0, "test-cid"
        );

        escrow.raiseDispute(
            1, 0, "Payment disagreement"
        );

        uint256 freelancerBefore = FREELANCER.balance;
        uint256 clientBefore = address(this).balance;

        vm.prank(ARBITER);
        escrow.resolveDispute(
            1, 0, releaseToFreelancer
        );

        (
            FreelanceEscrow.Agreement memory agreement,
            FreelanceEscrow.Milestone[] memory milestones
        ) = escrow.getAgreement(1);

        uint256 expectedReleased =
            releaseToFreelancer ? a : 0;

        uint256 expectedRefunded =
            releaseToFreelancer ? 0 : a;

        assertEq(
            agreement.totalReleased,
            expectedReleased
        );

        assertEq(
            agreement.totalRefunded,
            expectedRefunded
        );

        assertEq(agreement.activeDisputeCount, 0);

        assertEq(
            FREELANCER.balance - freelancerBefore,
            expectedReleased
        );

        assertEq(
            address(this).balance - clientBefore,
            expectedRefunded
        );

        uint256 locked =
            agreement.totalDeposited -
            agreement.totalReleased -
            agreement.totalRefunded;

        assertEq(locked, b);
        assertEq(address(escrow).balance, locked);

        assertEq(
            agreement.totalReleased +
            agreement.totalRefunded +
            locked,
            total
        );

        assertTrue(
            milestones[0].state ==
                (
                    releaseToFreelancer
                        ? FreelanceEscrow.MilestoneState.PAID
                        : FreelanceEscrow.MilestoneState.REFUNDED
                )
        );

        assertTrue(
            agreement.state ==
                FreelanceEscrow.ContractState.ACTIVE
        );
    }
}
