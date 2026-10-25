
 // SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IEscrowForTest {
    function createAgreement(
        string calldata projectTitle,
        address payable freelancer,
        address arbiter,
        string[] calldata milestoneTitles,
        uint256[] calldata milestoneAmounts
    ) external payable returns (uint256);

    function submitMilestoneEvidence(
        uint256 agreementId,
        uint256 milestoneId,
        string calldata cid
    ) external;

    function cancelAndRefund(
        uint256 agreementId
    ) external;
}

contract RejectingReceiver {
    error ETHRejected();

    // Refuse incoming ETH
    receive() external payable {
        revert ETHRejected();
    }

    // Simulate a Client that refuses refunds
    function createAsClient(
        address escrow,
        string calldata projectTitle,
        address payable freelancer,
        address arbiter,
        string[] calldata milestoneTitles,
        uint256[] calldata milestoneAmounts
    ) external payable {
        IEscrowForTest(escrow).createAgreement{
            value: msg.value
        }(
            projectTitle,
            freelancer,
            arbiter,
            milestoneTitles,
            milestoneAmounts
        );
    }

    // Simulate a Freelancer submitting evidence
    function submitAsFreelancer(
        address escrow,
        uint256 agreementId,
        uint256 milestoneId,
        string calldata cid
    ) external {
        IEscrowForTest(escrow).submitMilestoneEvidence(
            agreementId,
            milestoneId,
            cid
        );
    }

    // Simulate a Client requesting cancellation
    function cancelAsClient(
        address escrow,
        uint256 agreementId
    ) external {
        IEscrowForTest(escrow).cancelAndRefund(agreementId);
    }
}
