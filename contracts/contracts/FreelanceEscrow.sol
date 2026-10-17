
 // SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract FreelanceEscrow is ReentrancyGuard {

    // ===== ENUMS =====

    enum ContractState {
        ACTIVE, DISPUTED, COMPLETED, CANCELLED
    }

    enum MilestoneState {
        PENDING, SUBMITTED, PAID, DISPUTED, REFUNDED
    }

    // ===== STRUCTS =====

    struct Milestone {
        string title;
        uint256 amount;
        string evidenceCID;
        string disputeReason;
        MilestoneState state;
    }

    struct Agreement {
        uint256 id;
        string projectTitle;
        address payable client;
        address payable freelancer;
        address arbiter;
        uint256 totalDeposited;
        uint256 totalReleased;
        uint256 totalRefunded;
        uint256 activeDisputeCount;
        ContractState state;
    }

    struct AgreementView {
        Agreement agreement;
        Milestone[] milestones;
    }

    // ===== STORAGE =====

    uint256 public agreementCount;

    mapping(uint256 => Agreement) public agreements;
    mapping(uint256 => Milestone[]) private agreementMilestones;

    // ===== CUSTOM ERRORS =====

    error AgreementNotFound(uint256 agreementId);
    error MilestoneNotFound(uint256 agreementId, uint256 milestoneId);
    error NotClient(address caller);
    error NotFreelancer(address caller);
    error NotArbiter(address caller);
    error NotParticipant(address caller);
    error InvalidAddress();
    error DuplicateRoles();
    error InvalidMilestoneCount();
    error InvalidMilestoneAmount(uint256 milestoneId);
    error DepositMismatch(uint256 expected, uint256 received);
    error EmptyText();
    error TextTooLong();
    error InvalidAgreementState();
    error InvalidMilestoneState();
    error CancellationNotAllowed();
    error TransferFailed();
    error DirectETHNotAccepted();

    // ===== EVENTS =====

    event EscrowCreated(
        uint256 indexed agreementId,
        address indexed client,
        address indexed freelancer,
        address arbiter,
        uint256 totalAmount
    );

    event Deposited(
        uint256 indexed agreementId,
        address indexed client,
        uint256 amount
    );

    event MilestoneSubmitted(
        uint256 indexed agreementId,
        uint256 indexed milestoneId,
        string cid
    );

    event MilestoneApproved(
        uint256 indexed agreementId,
        uint256 indexed milestoneId
    );

    event PaymentReleased(
        uint256 indexed agreementId,
        uint256 indexed milestoneId,
        address indexed freelancer,
        uint256 amount
    );

    event DisputeRaised(
        uint256 indexed agreementId,
        uint256 indexed milestoneId,
        address indexed raisedBy,
        string reason
    );

    event DisputeResolved(
        uint256 indexed agreementId,
        uint256 indexed milestoneId,
        address indexed winner,
        uint256 amount
    );

    event RefundClaimed(
        uint256 indexed agreementId,
        address indexed client,
        uint256 amount
    );

    // ===== SC-01: CREATE AGREEMENT =====

    function createAgreement(
        string calldata projectTitle,
        address payable freelancer,
        address arbiter,
        string[] calldata milestoneTitles,
        uint256[] calldata milestoneAmounts
    ) external payable returns (uint256 agreementId) {
        revert("TODO: SC-01");
    }

    // ===== SC-02: SUBMIT EVIDENCE =====

    function submitMilestoneEvidence(
        uint256 agreementId,
        uint256 milestoneId,
        string calldata cid
    ) external {
        revert("TODO: SC-02");
    }

    // ===== SC-03: APPROVE & PAY =====

    function approveMilestone(
        uint256 agreementId,
        uint256 milestoneId
    ) external nonReentrant {
        revert("TODO: SC-03");
    }

    // ===== SC-04: RAISE DISPUTE =====

    function raiseDispute(
        uint256 agreementId,
        uint256 milestoneId,
        string calldata reason
    ) external {
        revert("TODO: SC-04");
    }

    // ===== SC-05: RESOLVE DISPUTE =====

    function resolveDispute(
        uint256 agreementId,
        uint256 milestoneId,
        bool releaseToFreelancer
    ) external nonReentrant {
        revert("TODO: SC-05");
    }

    // ===== SC-06: CANCEL & REFUND =====

    function cancelAndRefund(
        uint256 agreementId
    ) external nonReentrant {
        revert("TODO: SC-06");
    }

    // ===== SC-07: VIEW FUNCTIONS =====

    function getAgreement(
        uint256 agreementId
    ) external view returns (
        Agreement memory agreement,
        Milestone[] memory milestones
    ) {
        revert("TODO: SC-07");
    }

    function getAllAgreements()
        external view
        returns (AgreementView[] memory result)
    {
        revert("TODO: SC-07");
    }

    // ===== REJECT DIRECT ETH =====

    receive() external payable {
        revert DirectETHNotAccepted();
    }

    fallback() external payable {
        revert DirectETHNotAccepted();
    }
}
