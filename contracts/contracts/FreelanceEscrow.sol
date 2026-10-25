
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

    // 1. Validate addresses
    if (freelancer == address(0) || arbiter == address(0)) {
        revert InvalidAddress();
    }

    if (
        freelancer == msg.sender ||
        arbiter == msg.sender ||
        freelancer == arbiter
    ) {
        revert DuplicateRoles();
    }

    // 2. Validate milestone count
    uint256 count = milestoneTitles.length;

    if (
        count == 0 ||
        count > 20 ||
        count != milestoneAmounts.length
    ) {
        revert InvalidMilestoneCount();
    }

    // 3. Validate project title
    uint256 projectTitleLength = bytes(projectTitle).length;

    if (projectTitleLength == 0) {
        revert EmptyText();
    }

    if (projectTitleLength > 120) {
        revert TextTooLong();
    }

    // 4. Validate milestones and calculate total
    uint256 totalAmount = 0;

    for (uint256 i = 0; i < count; ++i) {
        uint256 titleLength = bytes(milestoneTitles[i]).length;

        if (titleLength == 0) {
            revert EmptyText();
        }

        if (titleLength > 100) {
            revert TextTooLong();
        }

        uint256 amount = milestoneAmounts[i];

        if (amount == 0) {
            revert InvalidMilestoneAmount(i);
        }

        totalAmount += amount;
    }

    // 5. Validate ETH deposit
    if (msg.value != totalAmount) {
        revert DepositMismatch(totalAmount, msg.value);
    }

    // 6. Create Agreement
    ++agreementCount;
    agreementId = agreementCount;

    Agreement storage agreement = agreements[agreementId];

    agreement.id = agreementId;
    agreement.projectTitle = projectTitle;
    agreement.client = payable(msg.sender);
    agreement.freelancer = freelancer;
    agreement.arbiter = arbiter;
    agreement.totalDeposited = msg.value;
    agreement.totalReleased = 0;
    agreement.totalRefunded = 0;
    agreement.activeDisputeCount = 0;
    agreement.state = ContractState.ACTIVE;

    // 7. Create Milestones
    Milestone[] storage milestones =
        agreementMilestones[agreementId];

    for (uint256 i = 0; i < count; ++i) {
        milestones.push(
            Milestone({
                title: milestoneTitles[i],
                amount: milestoneAmounts[i],
                evidenceCID: "",
                disputeReason: "",
                state: MilestoneState.PENDING
            })
        );
    }

    // 8. Emit events
    emit EscrowCreated(
        agreementId,
        msg.sender,
        freelancer,
        arbiter,
        totalAmount
    );

    emit Deposited(
        agreementId,
        msg.sender,
        msg.value
    );

    return agreementId;
}


    // ===== SC-02: SUBMIT EVIDENCE =====


function submitMilestoneEvidence(
    uint256 agreementId,
    uint256 milestoneId,
    string calldata cid
) external {
    // 1. Validate Agreement ID
    if (agreementId == 0 || agreementId > agreementCount) {
        revert AgreementNotFound(agreementId);
    }

    Agreement storage agreement = agreements[agreementId];

    // 2. Only assigned Freelancer
    if (msg.sender != agreement.freelancer) {
        revert NotFreelancer(msg.sender);
    }

    // 3. Validate Agreement state
    if (
        agreement.state != ContractState.ACTIVE &&
        agreement.state != ContractState.DISPUTED
    ) {
        revert InvalidAgreementState();
    }

    // 4. Validate Milestone ID
    if (milestoneId >= agreementMilestones[agreementId].length) {
        revert MilestoneNotFound(agreementId, milestoneId);
    }

    Milestone storage milestone =
        agreementMilestones[agreementId][milestoneId];

    // 5. Only PENDING or SUBMITTED milestones
    if (
        milestone.state != MilestoneState.PENDING &&
        milestone.state != MilestoneState.SUBMITTED
    ) {
        revert InvalidMilestoneState();
    }

    // 6. Validate CID length
    uint256 cidLength = bytes(cid).length;

    if (cidLength == 0) {
        revert EmptyText();
    }

    if (cidLength > 128) {
        revert TextTooLong();
    }

    // 7. Save or replace evidence CID
    milestone.evidenceCID = cid;
    milestone.state = MilestoneState.SUBMITTED;

    // 8. Emit event
    emit MilestoneSubmitted(
        agreementId,
        milestoneId,
        cid
    );
}


    // ===== SC-03: APPROVE & PAY =====


function approveMilestone(
    uint256 agreementId,
    uint256 milestoneId
) external nonReentrant {
    // 1. Validate Agreement ID
    if (agreementId == 0 || agreementId > agreementCount) {
        revert AgreementNotFound(agreementId);
    }

    Agreement storage agreement = agreements[agreementId];

    // 2. Only Client can approve
    if (msg.sender != agreement.client) {
        revert NotClient(msg.sender);
    }

    // 3. Validate Agreement state
    if (
        agreement.state != ContractState.ACTIVE &&
        agreement.state != ContractState.DISPUTED
    ) {
        revert InvalidAgreementState();
    }

    // 4. Validate Milestone ID
    if (milestoneId >= agreementMilestones[agreementId].length) {
        revert MilestoneNotFound(agreementId, milestoneId);
    }

    Milestone storage milestone =
        agreementMilestones[agreementId][milestoneId];

    // 5. Only SUBMITTED milestone can be approved
    if (milestone.state != MilestoneState.SUBMITTED) {
        revert InvalidMilestoneState();
    }

    uint256 amount = milestone.amount;

    // 6. Check remaining escrow funds
    uint256 settled =
        agreement.totalReleased + agreement.totalRefunded;

    if (
        settled > agreement.totalDeposited ||
        amount > agreement.totalDeposited - settled
    ) {
        revert InvalidAgreementState();
    }

    // 7. Effects: Update state and accounting
    milestone.state = MilestoneState.PAID;
    agreement.totalReleased += amount;

    _refreshAgreementState(agreementId);

    // 8. Interaction: Transfer ETH to Freelancer
    (bool success, ) = agreement.freelancer.call{value: amount}("");

    if (!success) {
        revert TransferFailed();
    }

    // 9. Emit events
    emit MilestoneApproved(agreementId, milestoneId);

    emit PaymentReleased(
        agreementId,
        milestoneId,
        agreement.freelancer,
        amount
    );
}


    // ===== SC-04: RAISE DISPUTE =====


function raiseDispute(
    uint256 agreementId,
    uint256 milestoneId,
    string calldata reason
) external {
    // 1. Validate Agreement ID
    if (agreementId == 0 || agreementId > agreementCount) {
        revert AgreementNotFound(agreementId);
    }

    Agreement storage agreement = agreements[agreementId];

    // 2. Only Client or Freelancer
    if (
        msg.sender != agreement.client &&
        msg.sender != agreement.freelancer
    ) {
        revert NotParticipant(msg.sender);
    }

    // 3. Validate Agreement state
    if (
        agreement.state != ContractState.ACTIVE &&
        agreement.state != ContractState.DISPUTED
    ) {
        revert InvalidAgreementState();
    }

    // 4. Validate Milestone ID
    if (milestoneId >= agreementMilestones[agreementId].length) {
        revert MilestoneNotFound(agreementId, milestoneId);
    }

    Milestone storage milestone =
        agreementMilestones[agreementId][milestoneId];

    // 5. Only SUBMITTED milestones can be disputed
    if (milestone.state != MilestoneState.SUBMITTED) {
        revert InvalidMilestoneState();
    }

    // 6. Validate dispute reason
    uint256 reasonLength = bytes(reason).length;

    if (reasonLength == 0) {
        revert EmptyText();
    }

    if (reasonLength > 500) {
        revert TextTooLong();
    }

    // 7. Update state
    milestone.disputeReason = reason;
    milestone.state = MilestoneState.DISPUTED;

    ++agreement.activeDisputeCount;
    agreement.state = ContractState.DISPUTED;

    // 8. Emit event
    emit DisputeRaised(
        agreementId,
        milestoneId,
        msg.sender,
        reason
    );
}


    // ===== SC-05: RESOLVE DISPUTE =====


function resolveDispute(
    uint256 agreementId,
    uint256 milestoneId,
    bool releaseToFreelancer
) external nonReentrant {
    // 1. Validate Agreement ID
    if (agreementId == 0 || agreementId > agreementCount) {
        revert AgreementNotFound(agreementId);
    }

    Agreement storage agreement = agreements[agreementId];

    // 2. Only Arbiter can resolve
    if (msg.sender != agreement.arbiter) {
        revert NotArbiter(msg.sender);
    }

    // 3. Agreement must be DISPUTED
    if (agreement.state != ContractState.DISPUTED) {
        revert InvalidAgreementState();
    }

    // 4. Validate Milestone ID
    if (milestoneId >= agreementMilestones[agreementId].length) {
        revert MilestoneNotFound(agreementId, milestoneId);
    }

    Milestone storage milestone =
        agreementMilestones[agreementId][milestoneId];

    // 5. Validate Milestone state
    if (milestone.state != MilestoneState.DISPUTED) {
        revert InvalidMilestoneState();
    }

    if (agreement.activeDisputeCount == 0) {
        revert InvalidAgreementState();
    }

    uint256 amount = milestone.amount;

    // 6. Check remaining escrow funds
    uint256 settled =
        agreement.totalReleased + agreement.totalRefunded;

    if (
        settled > agreement.totalDeposited ||
        amount > agreement.totalDeposited - settled
    ) {
        revert InvalidAgreementState();
    }

    // 7. Effects: update accounting and milestone
    address payable recipient;

    if (releaseToFreelancer) {
        milestone.state = MilestoneState.PAID;
        agreement.totalReleased += amount;
        recipient = agreement.freelancer;
    } else {
        milestone.state = MilestoneState.REFUNDED;
        agreement.totalRefunded += amount;
        recipient = agreement.client;
    }

    --agreement.activeDisputeCount;

    // 8. Refresh Agreement state
    _refreshAgreementState(agreementId);

    // 9. Interaction: transfer ETH
    (bool success, ) = recipient.call{value: amount}("");

    if (!success) {
        revert TransferFailed();
    }

    // 10. Emit event
    emit DisputeResolved(
        agreementId,
        milestoneId,
        recipient,
        amount
    );
}


    // ===== SC-06: CANCEL & REFUND =====


function cancelAndRefund(
    uint256 agreementId
) external nonReentrant {
    // 1. Validate Agreement ID
    if (agreementId == 0 || agreementId > agreementCount) {
        revert AgreementNotFound(agreementId);
    }

    Agreement storage agreement = agreements[agreementId];

    // 2. Only Client can cancel
    if (msg.sender != agreement.client) {
        revert NotClient(msg.sender);
    }

    // 3. Validate cancellation conditions
    if (
        agreement.state != ContractState.ACTIVE ||
        agreement.totalReleased != 0 ||
        agreement.totalRefunded != 0 ||
        agreement.activeDisputeCount != 0
    ) {
        revert CancellationNotAllowed();
    }

    // 4. All milestones must be PENDING
    Milestone[] storage milestones =
        agreementMilestones[agreementId];

    for (uint256 i = 0; i < milestones.length; ++i) {
        if (milestones[i].state != MilestoneState.PENDING) {
            revert CancellationNotAllowed();
        }
    }

    // 5. Effects: update state and accounting
    uint256 refundAmount = agreement.totalDeposited;

    agreement.state = ContractState.CANCELLED;
    agreement.totalRefunded = refundAmount;

    // 6. Interaction: refund Client
    (bool success, ) = agreement.client.call{
        value: refundAmount
    }("");

    if (!success) {
        revert TransferFailed();
    }

    // 7. Emit event
    emit RefundClaimed(
        agreementId,
        agreement.client,
        refundAmount
    );
}


    // ===== SC-07: VIEW FUNCTIONS =====


function getAgreement(
    uint256 agreementId
) external view returns (
    Agreement memory agreement,
    Milestone[] memory milestones
) {
    // Validate Agreement ID
    if (agreementId == 0 || agreementId > agreementCount) {
        revert AgreementNotFound(agreementId);
    }

    // Read Agreement
    agreement = agreements[agreementId];

    // Read all Milestones
    milestones = agreementMilestones[agreementId];
}



function getAllAgreements()
    external view
    returns (AgreementView[] memory result)
{
    uint256 count = agreementCount;

    // Allocate result array
    result = new AgreementView[](count);

    // Agreement IDs start from 1
    for (uint256 i = 1; i <= count; ++i) {
        Agreement memory agreement = agreements[i];

        Milestone[] memory milestones =
            agreementMilestones[i];

        result[i - 1] = AgreementView({
            agreement: agreement,
            milestones: milestones
        });
    }
}



function _refreshAgreementState(
    uint256 agreementId
) private {
    Agreement storage agreement = agreements[agreementId];

    Milestone[] storage milestones =
        agreementMilestones[agreementId];

    bool allSettled = true;

    for (uint256 i = 0; i < milestones.length; ++i) {
        if (
            milestones[i].state != MilestoneState.PAID &&
            milestones[i].state != MilestoneState.REFUNDED
        ) {
            allSettled = false;
            break;
        }
    }

    if (allSettled && agreement.activeDisputeCount == 0) {
        agreement.state = ContractState.COMPLETED;
    } else if (agreement.activeDisputeCount > 0) {
        agreement.state = ContractState.DISPUTED;
    } else {
        agreement.state = ContractState.ACTIVE;
    }
}


    // ===== REJECT DIRECT ETH =====

    receive() external payable {
        revert DirectETHNotAccepted();
    }

    fallback() external payable {
        revert DirectETHNotAccepted();
    }
}
