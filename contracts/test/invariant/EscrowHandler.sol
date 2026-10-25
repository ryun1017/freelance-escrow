
 // SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {FreelanceEscrow} from "../../contracts/FreelanceEscrow.sol";

contract EscrowHandler is Test {
    FreelanceEscrow public escrow;

    address public constant CLIENT = address(0xA11CE);
    address public constant FREELANCER = address(0xBEEF);
    address public constant ARBITER = address(0xCAFE);
    address public constant VISITOR = address(0xD00D);

    uint256 public constant MAX_AGREEMENTS = 6;

    mapping(uint256 => mapping(uint256 => uint256))
        public settlementCount;

    mapping(uint256 => mapping(uint256 => uint256))
        public settledValue;

    bool public terminalViolation;
    bool public monotonicViolation;

    uint256 public created;
    uint256 public submitted;
    uint256 public approved;
    uint256 public disputed;
    uint256 public resolved;
    uint256 public cancelled;

    constructor(FreelanceEscrow _escrow) {
        escrow = _escrow;
    }

    function _amount(uint96 seed)
        internal pure returns (uint256)
    {
        return (uint256(seed) % (1000 ether)) + 1;
    }

    function _pick(uint256 agreementSeed, uint256 milestoneSeed)
        internal view returns (uint256 id, uint256 mid)
    {
        id = (agreementSeed % escrow.agreementCount()) + 1;
        mid = milestoneSeed % 2;
    }

    // ACTION 1: Create funded Agreement
    function createAgreement(
        uint96 seed1,
        uint96 seed2
    ) external {
        if (escrow.agreementCount() >= MAX_AGREEMENTS) {
            return;
        }

        uint256 a = _amount(seed1);
        uint256 b = _amount(seed2);
        uint256 total = a + b;

        string[] memory titles = new string[](2);
        titles[0] = "Design";
        titles[1] = "Implementation";

        uint256[] memory amounts = new uint256[](2);
        amounts[0] = a;
        amounts[1] = b;

        vm.deal(CLIENT, CLIENT.balance + total);

        vm.prank(CLIENT);
        escrow.createAgreement{value: total}(
            "Invariant Project",
            payable(FREELANCER),
            ARBITER,
            titles,
            amounts
        );

        ++created;
    }

    // ACTION 2: Submit or resubmit CID
    function submitEvidence(
        uint256 agreementSeed,
        uint256 milestoneSeed
    ) external {
        if (escrow.agreementCount() == 0) return;

        (uint256 id, uint256 mid) =
            _pick(agreementSeed, milestoneSeed);

        (
            FreelanceEscrow.Agreement memory beforeA,
            FreelanceEscrow.Milestone[] memory beforeM
        ) = escrow.getAgreement(id);

        if (
            beforeA.state != FreelanceEscrow.ContractState.ACTIVE &&
            beforeA.state != FreelanceEscrow.ContractState.DISPUTED
        ) return;

        if (
            beforeM[mid].state != FreelanceEscrow.MilestoneState.PENDING &&
            beforeM[mid].state != FreelanceEscrow.MilestoneState.SUBMITTED
        ) return;

        vm.prank(FREELANCER);
        escrow.submitMilestoneEvidence(id, mid, "test-cid");

        ++submitted;
        _audit(id, beforeA, beforeM);
    }

    // ACTION 3: Approve and release ETH
    function approve(
        uint256 agreementSeed,
        uint256 milestoneSeed
    ) external {
        if (escrow.agreementCount() == 0) return;

        (uint256 id, uint256 mid) =
            _pick(agreementSeed, milestoneSeed);

        (
            FreelanceEscrow.Agreement memory beforeA,
            FreelanceEscrow.Milestone[] memory beforeM
        ) = escrow.getAgreement(id);

        if (
            beforeM[mid].state != FreelanceEscrow.MilestoneState.SUBMITTED
        ) return;

        uint256 balanceBefore = FREELANCER.balance;

        vm.prank(CLIENT);
        escrow.approveMilestone(id, mid);

        settlementCount[id][mid]++;
        settledValue[id][mid] +=
            FREELANCER.balance - balanceBefore;

        ++approved;
        _audit(id, beforeA, beforeM);
    }

    // ACTION 4: Raise dispute
    function raiseDispute(
        uint256 agreementSeed,
        uint256 milestoneSeed
    ) external {
        if (escrow.agreementCount() == 0) return;

        (uint256 id, uint256 mid) =
            _pick(agreementSeed, milestoneSeed);

        (
            FreelanceEscrow.Agreement memory beforeA,
            FreelanceEscrow.Milestone[] memory beforeM
        ) = escrow.getAgreement(id);

        if (
            beforeM[mid].state != FreelanceEscrow.MilestoneState.SUBMITTED
        ) return;

        vm.prank(CLIENT);
        escrow.raiseDispute(id, mid, "Work disputed");

        ++disputed;
        _audit(id, beforeA, beforeM);
    }

    // ACTION 5: Resolve dispute
    function resolveDispute(
        uint256 agreementSeed,
        uint256 milestoneSeed,
        bool releaseToFreelancer
    ) external {
        if (escrow.agreementCount() == 0) return;

        (uint256 id, uint256 mid) =
            _pick(agreementSeed, milestoneSeed);

        (
            FreelanceEscrow.Agreement memory beforeA,
            FreelanceEscrow.Milestone[] memory beforeM
        ) = escrow.getAgreement(id);

        if (
            beforeM[mid].state != FreelanceEscrow.MilestoneState.DISPUTED
        ) return;

        address recipient =
            releaseToFreelancer ? FREELANCER : CLIENT;

        uint256 balanceBefore = recipient.balance;

        vm.prank(ARBITER);
        escrow.resolveDispute(
            id, mid, releaseToFreelancer
        );

        settlementCount[id][mid]++;
        settledValue[id][mid] +=
            recipient.balance - balanceBefore;

        ++resolved;
        _audit(id, beforeA, beforeM);
    }

    // ACTION 6: Cancel before work starts
    function cancelAgreement(uint256 agreementSeed) external {
        if (escrow.agreementCount() == 0) return;

        uint256 id =
            (agreementSeed % escrow.agreementCount()) + 1;

        (
            FreelanceEscrow.Agreement memory beforeA,
            FreelanceEscrow.Milestone[] memory beforeM
        ) = escrow.getAgreement(id);

        if (
            beforeA.state != FreelanceEscrow.ContractState.ACTIVE ||
            beforeA.totalReleased != 0 ||
            beforeA.totalRefunded != 0 ||
            beforeA.activeDisputeCount != 0
        ) return;

        for (uint256 i = 0; i < beforeM.length; ++i) {
            if (
                beforeM[i].state !=
                FreelanceEscrow.MilestoneState.PENDING
            ) return;
        }

        vm.prank(CLIENT);
        escrow.cancelAndRefund(id);

        ++cancelled;
        _audit(id, beforeA, beforeM);
    }

    // Track historical state violations.
    function _audit(
        uint256 id,
        FreelanceEscrow.Agreement memory beforeA,
        FreelanceEscrow.Milestone[] memory beforeM
    ) internal {
        (
            FreelanceEscrow.Agreement memory afterA,
            FreelanceEscrow.Milestone[] memory afterM
        ) = escrow.getAgreement(id);

        if (
            afterA.totalReleased < beforeA.totalReleased ||
            afterA.totalRefunded < beforeA.totalRefunded
        ) {
            monotonicViolation = true;
        }

        if (
            beforeA.state == FreelanceEscrow.ContractState.COMPLETED ||
            beforeA.state == FreelanceEscrow.ContractState.CANCELLED
        ) {
            if (afterA.state != beforeA.state) {
                terminalViolation = true;
            }
        }

        for (uint256 i = 0; i < beforeM.length; ++i) {
            if (
                beforeM[i].state == FreelanceEscrow.MilestoneState.PAID ||
                beforeM[i].state == FreelanceEscrow.MilestoneState.REFUNDED
            ) {
                if (afterM[i].state != beforeM[i].state) {
                    terminalViolation = true;
                }
            }
        }
    }
}
